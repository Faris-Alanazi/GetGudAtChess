import type { EngineLine } from '../contracts/types';
import { load } from '../core/board';
import type { EngineWorker } from '../core/engine/pool';
import { isBoundLine, parseInfoLine, toEngineLines, type RawLine } from '../core/engine/uci';

export interface LiveUpdate { lines: EngineLine[]; depth: number; done: boolean }
export interface LiveOptions { lines: number; /** 0 = until stopped */ seconds: number }
type Listener = (u: LiveUpdate) => void;

interface Job { fen: string; opts: LiveOptions; cb: Listener; want: number }
interface Running extends Job { lines: Map<number, RawLine>; cancelled: boolean }

/**
 * The analysis board's engine: one worker, one position at a time, lines streamed as each depth
 * finishes. A new position stops the old search first; the old search's late lines are dropped.
 */
export class LiveSearch {
  private worker: EngineWorker | null = null;
  private ready: Promise<void> | null = null;
  private waiters: { test: (l: string) => boolean; resolve: () => void }[] = [];
  private current: Running | null = null;
  private pending: Job | null = null;
  private launching = false;

  constructor(private readonly createWorker: () => EngineWorker) {}

  start(fen: string, opts: LiveOptions, cb: Listener): void {
    const chess = load(fen);
    const legal = chess ? chess.moves().length : 0;
    this.cancelCurrent();
    this.pending = null;
    if (legal === 0) {
      cb({ lines: [], depth: 0, done: true });
      return;
    }
    const lines = Math.max(1, Math.min(5, Math.floor(opts.lines)));
    this.pending = { fen, opts: { ...opts, lines }, cb, want: Math.min(lines, legal) };
    if (!this.current) void this.launch();
  }

  /** Stop thinking; the lines found so far are reported once more, as final. */
  stop(): void {
    this.pending = null;
    if (this.current) this.send('stop');
  }

  terminate(): void {
    this.pending = null;
    if (this.current) this.current.cancelled = true;
    this.current = null;
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }

  private cancelCurrent(): void {
    if (!this.current) return;
    this.current.cancelled = true;
    this.send('stop');
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private boot(): Promise<void> {
    if (!this.ready) {
      const w = this.createWorker();
      this.worker = w;
      w.onmessage = (ev: MessageEvent) => {
        for (const l of String(ev.data).split('\n')) this.receive(l.trim());
      };
      this.ready = (async () => {
        const uciok = this.waitFor((l) => l === 'uciok');
        this.send('uci');
        await uciok;
        const ok = this.waitFor((l) => l === 'readyok');
        this.send('isready');
        await ok;
      })();
    }
    return this.ready;
  }

  private waitFor(test: (l: string) => boolean): Promise<void> {
    return new Promise((resolve) => this.waiters.push({ test, resolve }));
  }

  private async launch(): Promise<void> {
    if (this.launching) return;
    this.launching = true;
    try {
      await this.boot();
    } finally {
      this.launching = false;
    }
    const job = this.pending;
    if (!job || this.current) return;
    this.pending = null;
    this.current = { ...job, lines: new Map(), cancelled: false };
    this.send(`setoption name MultiPV value ${job.opts.lines}`);
    this.send(`position fen ${job.fen}`);
    this.send(job.opts.seconds > 0 ? `go movetime ${Math.round(job.opts.seconds * 1000)}` : 'go infinite');
  }

  private emit(r: Running, done: boolean): void {
    if (r.cancelled) return;
    const raw = [...r.lines.values()].filter((l) => l.multipv <= r.want);
    const depth = r.lines.get(1)?.depth ?? 0;
    r.cb({ lines: toEngineLines(r.fen, raw), depth, done });
  }

  private receive(l: string): void {
    if (!l) return;
    const r = this.current;
    if (l.startsWith('bestmove')) {
      if (r) this.emit(r, true);
      this.current = null;
      if (this.pending) void this.launch();
    } else if (r && l.startsWith('info') && !isBoundLine(l)) {
      const p = parseInfoLine(l);
      if (p) {
        r.lines.set(p.multipv, p);
        if (p.multipv === r.want) this.emit(r, false);
      }
    }
    const i = this.waiters.findIndex((w) => w.test(l));
    if (i >= 0) this.waiters.splice(i, 1)[0].resolve();
  }
}
