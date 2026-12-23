import type { EngineLine } from '../../contracts/types';
import { uciToSan } from '../board';
import { winPercent } from '../win';

export interface RawLine { multipv: number; depth: number; cp?: number; mate?: number; pv: string[] }

/** Parse one UCI `info` line that carries a score and a principal variation; null otherwise. */
export function parseInfoLine(line: string): RawLine | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  let multipv = 1;
  let depth = 0;
  let cp: number | undefined;
  let mate: number | undefined;
  let pv: string[] | undefined;
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'string') return null;
    if (k === 'multipv') multipv = Number(t[++i]);
    else if (k === 'depth') depth = Number(t[++i]);
    else if (k === 'score') {
      const kind = t[++i];
      const v = Number(t[++i]);
      if (kind === 'cp') cp = v;
      else if (kind === 'mate') mate = v;
    } else if (k === 'pv') {
      pv = t.slice(i + 1);
      break;
    }
  }
  if ((cp === undefined && mate === undefined) || !pv || pv.length === 0) return null;
  if (!Number.isFinite(multipv) || !Number.isFinite(depth)) return null;
  const out: RawLine = { multipv, depth, pv };
  if (mate !== undefined) out.mate = mate;
  else out.cp = cp;
  return out;
}

export function isBoundLine(line: string): boolean {
  return /\b(lowerbound|upperbound)\b/.test(line);
}

/**
 * Pick the final lines of a search. When a node limit stops Stockfish mid-iteration, its last
 * `info` lines can repeat a first move under two multipv numbers and leave out the best move,
 * so lines are kept per first move (latest wins), ranked by depth then score, with the
 * `bestmove` first, and renumbered 1..multipv.
 */
export function finalLines(byMove: Map<string, RawLine>, bestmove: string | undefined, multipv: number): RawLine[] {
  const score = (l: RawLine) => winPercent(l.cp, l.mate);
  const all = [...byMove.values()].sort((a, b) => b.depth - a.depth || score(b) - score(a));
  const i = bestmove ? all.findIndex((l) => l.pv[0] === bestmove) : -1;
  if (i > 0) all.unshift(...all.splice(i, 1));
  return all.slice(0, multipv).map((l, k) => ({ ...l, multipv: k + 1 }));
}

/** Turn raw engine lines into EngineLines for a position (san from chess.js, win from winPercent). */
export function toEngineLines(fen: string, raw: RawLine[]): EngineLine[] {
  return [...raw]
    .sort((a, b) => a.multipv - b.multipv)
    .map((r) => {
      const line: EngineLine = {
        uci: r.pv[0],
        san: uciToSan(fen, r.pv[0]) ?? r.pv[0],
        win: winPercent(r.cp, r.mate),
        pv: r.pv,
        depth: r.depth,
      };
      if (r.mate !== undefined) line.mate = r.mate;
      else line.cp = r.cp;
      return line;
    });
}

/**
 * One UCI engine conversation, independent of how lines travel (Web Worker in the browser,
 * the stockfish package in Node). Feed every output line to `receive`.
 */
export class UciSession {
  private waiters: { test: (l: string) => boolean; resolve: () => void }[] = [];
  private job: { lines: Map<string, RawLine>; multipv: number; resolve: (r: RawLine[]) => void } | null = null;

  constructor(private send: (cmd: string) => void) {}

  receive(line: string): void {
    for (const raw of line.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l) continue;
      if (this.job) {
        if (l.startsWith('bestmove')) {
          const j = this.job;
          this.job = null;
          const bm = l.split(/\s+/)[1];
          j.resolve(finalLines(j.lines, bm && bm !== '(none)' ? bm : undefined, j.multipv));
          continue;
        }
        if (l.startsWith('info') && !isBoundLine(l)) {
          const p = parseInfoLine(l);
          if (p) this.job.lines.set(p.pv[0], p);
        }
      }
      const i = this.waiters.findIndex((w) => w.test(l));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve();
    }
  }

  private waitFor(test: (l: string) => boolean): Promise<void> {
    return new Promise((resolve) => this.waiters.push({ test, resolve }));
  }

  async init(): Promise<void> {
    const ok = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await ok;
    await this.isReady();
  }

  async isReady(): Promise<void> {
    const ok = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await ok;
  }

  /**
   * One search; resolves with the last info line per multipv when `bestmove` arrives. `searchmoves`: only these first moves
   * (uci). `maxMs`: it ends after this time too, whichever comes first.
   */
  async search(fen: string, nodes: number, multipv: number, searchmoves?: string[], maxMs?: number): Promise<RawLine[]> {
    this.send('ucinewgame');
    this.send(`setoption name MultiPV value ${multipv}`);
    await this.isReady();
    const done = new Promise<RawLine[]>((resolve) => { this.job = { lines: new Map(), multipv, resolve }; });
    this.send(`position fen ${fen}`);
    this.send(`go nodes ${nodes}${maxMs ? ` movetime ${Math.round(maxMs)}` : ''}${searchmoves?.length ? ` searchmoves ${searchmoves.join(' ')}` : ''}`);
    return done;
  }

  stop(): void {
    this.send('stop');
  }
}
