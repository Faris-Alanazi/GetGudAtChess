// The engine behind the hints: ONE extra single-threaded Stockfish worker for the whole app, made with the app's own
// engine wrapper (core/engine/pool.ts, unchanged), started on first need and put to rest when there is nothing to do.
//
// Why its own worker, and not a share of the background analysis run's workers:
// - the run's engines are private to it (core/runner.ts makes one EnginePool per game and ends them with the run);
//   a pool has one plain queue with no priority and no way to drop a waiting job (pool.ts), and the run queues a
//   whole game's positions at once (core/analyse.ts), so a hint would wait behind up to a minute of work;
// - every other board feature already works this way next to the run (the game page's side-line engine, the free
//   board's engine, the bot), and the run never shares its workers, so this cannot break it;
// - pausing hints while a run is on would make the switches look broken right after a game: the automatic check
//   starts a background run as soon as new games arrive (store/autoSync.ts), which is exactly when they are reviewed.
// To stay light next to a run: one search at a time, ENGINE.exploreNodes each (about half a second to a second),
// only once the board has been still for a moment, never twice for the same position, and none at all when the
// position is already known (saved, searched before, or worked out by the page's own engine: see `prime`).
// A search already under way is not cut: the wrapper has no "stop" for one search, and ending the worker would cost
// a restart that is slower than letting it finish. Its answer is kept for when the player steps back.
import type { EngineLine } from '../../contracts/types';
import { ENGINE } from '../../contracts/config';
import { EnginePool } from '../../core/engine/pool';
import { positionKey } from '../../core/openings';

/** The part of the engine wrapper the hints use (tests pass a stand-in). */
export interface HintPool {
  analyse(fen: string, opts: { nodes: number; multipv: number }): Promise<EngineLine[]>;
  terminate(): void;
}

export const HINT_ENGINE = {
  /** The search for one position. */
  nodes: ENGINE.exploreNodes,
  /** One line: only the best move and its score are drawn. */
  multipv: 1,
  /**
   * A new search starts only once the board has stayed on one position this long (stepping fast starts nothing).
   * Longer than the free board's own engine waits (200 ms, BoardLabPage), so the position that engine searches is
   * handed over (`prime`) before this one would start on it.
   */
  settleMs: 250,
  /** The worker is ended after this long with nothing to do; what it found is kept. */
  idleMs: 120_000,
  /** Positions remembered, the oldest forgotten first. */
  keep: 500,
};
export type HintEngineOptions = typeof HINT_ENGINE;

/** The same position for the engine: pieces, side to move, castling, en passant (move counters left out). */
const keyOf = positionKey;

type Timer = ReturnType<typeof setTimeout>;

export class HintEngine {
  /** The last problem with the engine, in words; null once a search works again. */
  problem: string | null = null;

  private pool: HintPool | null = null;
  private readonly memo = new Map<string, EngineLine[]>();
  /** Positions the page's own engine is working out (see `prime`). */
  private readonly others = new Map<string, Promise<EngineLine[]>>();
  /** What the board wants now: position -> its full FEN, most important first. */
  private wanted = new Map<string, string>();
  private onReady: ((fen: string) => void) | null = null;
  private wish = 0;
  /** The position this engine is searching now. */
  private running: string | null = null;
  /** Raised by stop(): answers of a stopped engine are dropped. */
  private epoch = 0;
  private settled = true;
  private settleTimer: Timer | null = null;
  private idleTimer: Timer | null = null;

  constructor(
    private readonly makePool: () => HintPool = () => new EnginePool(1),
    private readonly o: HintEngineOptions = HINT_ENGINE,
  ) {}

  /** What the engine found for this position, if it has looked at it. */
  linesOf(fen: string): EngineLine[] | undefined {
    return this.memo.get(keyOf(fen));
  }

  /**
   * Lines the page's own engine found (or is finding) for a position, so the hint engine never searches it a second
   * time. A search still running is waited for; if it fails, the hint engine does the search itself.
   */
  prime(fen: string, lines: EngineLine[] | Promise<EngineLine[]>): void {
    const key = keyOf(fen);
    if (Array.isArray(lines)) {
      this.remember(key, lines);
      this.tell(key);
      return;
    }
    if (this.memo.has(key)) return;
    this.others.set(key, lines);
    lines.then(
      (found) => {
        if (this.others.get(key) !== lines) return;
        this.others.delete(key);
        this.remember(key, found);
        this.tell(key);
      },
      () => {
        if (this.others.get(key) !== lines) return;
        this.others.delete(key);
        this.pump();
      },
    );
  }

  /**
   * The positions the board needs now, most important first. Replaces what was wanted before: positions asked for
   * earlier and not started are dropped. `onReady` hears of each new answer (or of a problem). Returns a function
   * that withdraws this wish (when the board changes or the page closes).
   */
  want(fens: readonly string[], onReady: (fen: string) => void): () => void {
    const id = ++this.wish;
    this.wanted = new Map();
    for (const f of fens) if (!this.wanted.has(keyOf(f))) this.wanted.set(keyOf(f), f);
    this.onReady = onReady;
    this.clearIdle();
    this.settled = false;
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.settled = true;
      this.pump();
    }, this.o.settleMs);
    return () => {
      if (this.wish !== id) return;
      this.wanted = new Map();
      this.onReady = null;
      if (this.settleTimer !== null) clearTimeout(this.settleTimer);
      this.settleTimer = null;
      this.settled = true;
      this.pump();
    };
  }

  /** Ends the worker now (what it found is kept). The next wish starts a fresh one. */
  stop(): void {
    this.epoch++;
    this.running = null;
    this.wanted = new Map();
    this.onReady = null;
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    this.settled = true;
    this.clearIdle();
    this.endPool();
  }

  private next(): string | undefined {
    for (const [key, fen] of this.wanted) {
      if (!this.memo.has(key) && !this.others.has(key) && this.running !== key) return fen;
    }
    return undefined;
  }

  private pump(): void {
    if (this.running !== null) return;
    const fen = this.settled ? this.next() : undefined;
    if (fen === undefined) {
      if (this.settled) this.armIdle();
      return;
    }
    const key = keyOf(fen);
    const epoch = this.epoch;
    this.running = key;
    this.clearIdle();
    const pool = (this.pool ??= this.makePool());
    pool.analyse(fen, { nodes: this.o.nodes, multipv: this.o.multipv }).then(
      (lines) => {
        if (epoch !== this.epoch) return;
        this.running = null;
        this.problem = null;
        this.remember(key, lines);
        this.tell(key);
        this.pump();
      },
      (e: unknown) => {
        if (epoch !== this.epoch) return;
        this.running = null;
        this.problem = e instanceof Error ? e.message : String(e);
        // a broken engine is dropped; the next wish starts a fresh one (nothing more is tried on this one)
        if (this.pool === pool) this.endPool();
        const listener = this.onReady;
        this.wanted = new Map();
        listener?.(fen);
      },
    );
  }

  private remember(key: string, lines: EngineLine[]): void {
    this.memo.delete(key);
    this.memo.set(key, lines);
    while (this.memo.size > this.o.keep) {
      const oldest = this.memo.keys().next().value;
      if (oldest === undefined) break;
      this.memo.delete(oldest);
    }
  }

  private tell(key: string): void {
    const fen = this.wanted.get(key);
    if (fen !== undefined) this.onReady?.(fen);
  }

  private armIdle(): void {
    if (this.idleTimer !== null || this.pool === null) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.running === null) this.endPool();
    }, this.o.idleMs);
  }

  private clearIdle(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private endPool(): void {
    const p = this.pool;
    this.pool = null;
    try {
      p?.terminate();
    } catch {
      // already gone
    }
  }
}

/** The one hint engine of the app: no worker exists until a board first asks for a hint. */
export const hintEngine = new HintEngine();
