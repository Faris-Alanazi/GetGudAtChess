// The engine for the coach's fact tools, run in Node.
// Stockfish (the `stockfish` package, lite single-threaded build) runs in its own child process,
// so a search never blocks the dev server. One engine, one search at a time (a queue).
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Chess } from 'chess.js';
import type { EngineLine } from '../../src/contracts/types';
import { UciSession, toEngineLines } from '../../src/core/engine/uci';

export interface CoachEngine {
  /** `searchmoves`: only these first moves (uci), for example every move that takes nothing. `maxMs`: it ends after this time too. */
  analyse(fen: string, nodes: number, multipv: number, searchmoves?: string[], maxMs?: number): Promise<EngineLine[]>;
  close(): void;
}

/** How many answers of the engine are kept: a second question about the same position needs no new search. */
const KEPT = 60;
const copy = (lines: EngineLine[]): EngineLine[] => lines.map((l) => ({ ...l, pv: [...l.pv] }));

/** The last answers of an engine, each under what it was asked. */
export class KeptAnswers {
  private kept = new Map<string, EngineLine[]>();
  static key = (fen: string, nodes: number, multipv: number, searchmoves?: string[]): string => [fen, nodes, multipv, ...(searchmoves ?? ['all'])].join('|');

  get(key: string): EngineLine[] | undefined {
    const lines = this.kept.get(key);
    if (!lines) return undefined;
    this.kept.delete(key);
    this.kept.set(key, lines);
    return copy(lines);
  }

  /** `cut`: the time ended the search before it was through. The next one may get further, so this one is not kept. */
  put(key: string, lines: EngineLine[], cut: boolean): void {
    if (cut || !lines.length) return;
    this.kept.set(key, copy(lines));
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
  }
}

class ChildEngine implements CoachEngine {
  private child: ChildProcessWithoutNullStreams | null = null;
  private session: UciSession | null = null;
  private ready: Promise<void> | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private kept = new KeptAnswers();

  /** `gentle`: it gives way to everything else on the computer (the background jobs). */
  constructor(private appRoot: string, private gentle = false) {}

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    const require = createRequire(path.join(this.appRoot, 'package.json'));
    const findEngine = (require('stockfish') as { findEngine: (k: string) => string }).findEngine;
    const enginePath = findEngine('lite-single');
    const child = spawn(process.execPath, [enginePath], { stdio: 'pipe', windowsHide: true });
    this.child = child;
    if (this.gentle && child.pid !== undefined) {
      try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it then runs like any other program */ }
    }
    const session = new UciSession((cmd) => child.stdin.write(cmd + '\n'));
    this.session = session;
    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString('utf8');
      const i = buf.lastIndexOf('\n');
      if (i < 0) return;
      const text = buf.slice(0, i);
      buf = buf.slice(i + 1);
      session.receive(text);
    });
    child.on('exit', () => {
      // A crashed engine is started again on the next search.
      this.child = null;
      this.session = null;
      this.ready = null;
    });
    child.stdin.on('error', () => {});
    this.ready = session.init();
    return this.ready;
  }

  analyse(fen: string, nodes: number, multipv: number, searchmoves?: string[], maxMs?: number): Promise<EngineLine[]> {
    const chess = new Chess(fen); // throws on a bad position
    if (chess.moves().length === 0) return Promise.resolve([]);
    const key = KeptAnswers.key(fen, nodes, multipv, searchmoves);
    const had = this.kept.get(key);
    if (had) return Promise.resolve(had);
    const run = async () => {
      const meanwhile = this.kept.get(key); // the same question was waiting before this one
      if (meanwhile) return meanwhile;
      // a gentle engine gets almost no time while the computer is busy: it waits for its turn instead of giving up and
      // starting the same search again (measured: 2 seconds of work in two and a half minutes)
      await withTimeout(this.start(), this.gentle ? 5 * 60_000 : 30_000, 'The engine did not start.');
      const began = performance.now();
      const raw = await withTimeout(this.session!.search(fen, nodes, multipv, searchmoves, maxMs), this.gentle ? 15 * 60_000 : 60_000, 'The engine took too long.');
      const lines = toEngineLines(fen, raw);
      this.kept.put(key, lines, maxMs !== undefined && performance.now() - began >= maxMs);
      return lines;
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  close(): void {
    this.child?.kill();
    this.child = null;
    this.session = null;
    this.ready = null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** A separate engine of its own, for the background jobs that run several at once: it gives way to other programs. Close it when done. */
export function newEngine(appRoot: string): CoachEngine {
  return new ChildEngine(appRoot, true);
}

// One engine per Node process, kept across Vite config reloads.
const KEY = Symbol.for('chess-coach.engine');
type G = typeof globalThis & { [KEY]?: CoachEngine };

export function getEngine(appRoot: string): CoachEngine {
  const g = globalThis as G;
  g[KEY] ??= new ChildEngine(appRoot);
  return g[KEY]!;
}

export function closeEngine(): void {
  const g = globalThis as G;
  g[KEY]?.close();
  delete g[KEY];
}
