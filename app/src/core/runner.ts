import type { AnalysisTiming, GameAnalysis, GameRecord } from '../contracts/types';
import { ENGINE } from '../contracts/config';
import { analyseGame } from './analyse';
import { EnginePool } from './engine/pool';
import { parseStamp, type Budgets, type EngineChoice } from '../engine/presets';

/** Games that must be finished before a time-left estimate is shown. */
const ETA_MIN_GAMES = 3;

export interface RunnerProgress {
  total: number;
  done: number;
  running: string[];
  positionsDone: number;
  positionsTotal: number;
  startedAt: number;
  etaMs?: number;
  paused: boolean;
  /** Set while the engines rest so the computer can cool down: when they carry on. */
  restingUntil?: number;
}

/** A rest for the computer: after `everyMs` of running, every engine waits `forMs` before its next position. */
export interface RestPlan { everyMs: number; forMs: number }

/**
 * Analyses a list of games with `workers` engines: one game per engine, or, with fewer games than engines, each game
 * gets its share of them (one game: all of them). Each finished game is handed to `onGameDone` straight away, with the
 * real time it took (`timing`), so an interrupted run loses at most the games that were in progress. `pause` lets
 * running games finish and starts no new ones.
 */
export class AnalysisRunner {
  private queue: GameRecord[] = [];
  private pools: EnginePool[] = [];
  /** Engines per game, and engines at once in the whole run. */
  private perPool = 1;
  private engines = 1;
  /** Engine time and positions of the games finished so far: the run's own pace. */
  private ownMs = 0;
  private ownPositions = 0;
  private ownGames = 0;
  private controllers = new Map<string, AbortController>();
  private perGame = new Map<string, { done: number; total: number; positions: number }>();
  private finishedPositions = 0;
  private plannedPositions = 0;
  private total = 0;
  private done = 0;
  private startedAt = 0;
  private paused = false;
  private pausedAt = 0;
  private stopped = false;
  private wake: (() => void)[] = [];
  private activeSince = 0;
  private restUntil = 0;
  private restTimer: ReturnType<typeof setTimeout> | null = null;
  private restWaiters: (() => void)[] = [];

  constructor(
    private o: {
      workers: number;
      /** The engine file, budgets and stamp of the run: fixed for every game of the run (Lite Standard when left out). */
      workerUrl?: string;
      budgets?: Budgets;
      stamp?: string;
      /** The engine and strength of the run, saved in each game's timing (read from the stamp when left out). */
      choice?: EngineChoice;
      /** This computer's pace for the run's choice with `workers` at once (engine/timing.ts): engine ms per game position.
       *  It gives a time left from the start; the run's own pace takes over once a few games are done. */
      msPerPosition?: number;
      /** Tests pass a stand-in. */
      makePool?: (workerUrl: string | undefined, size: number) => EnginePool;
      onGameDone: (a: GameAnalysis) => void | Promise<void>;
      onProgress: (p: RunnerProgress) => void;
      onError?: (gameId: string, e: unknown) => void;
      /** Rest the engines now and then on long runs (none when left out). */
      rest?: RestPlan;
    },
  ) {}

  start(games: GameRecord[]): void {
    this.stop();
    this.stopped = false;
    this.paused = false;
    this.queue = [...games];
    this.total = games.length;
    this.done = 0;
    this.finishedPositions = 0;
    this.plannedPositions = games.reduce((s, g) => s + g.plyCount + 1, 0);
    this.perGame.clear();
    this.ownMs = 0;
    this.ownPositions = 0;
    this.ownGames = 0;
    this.startedAt = Date.now();
    this.pausedAt = 0;
    this.activeSince = this.startedAt;
    const workers = Math.max(1, Math.floor(this.o.workers) || 1);
    const n = Math.max(1, Math.min(workers, games.length || 1));
    // fewer games than engines: the engines are shared out, so a single game is checked by all of them
    this.perPool = Math.max(1, Math.floor(workers / n));
    this.engines = n * this.perPool;
    const make = this.o.makePool ?? ((url, size) => new EnginePool(size, url));
    this.pools = Array.from({ length: n }, () => make(this.o.workerUrl, this.perPool));
    this.emit();
    for (const pool of this.pools) void this.loop(pool);
  }

  pause(): void {
    if (!this.paused) this.pausedAt = Date.now();
    this.paused = true;
    this.emit();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.pausedAt = 0;
    // a pause was a rest too: the next rest is a full stretch away
    if (!this.restUntil) this.activeSince = Date.now();
    const w = this.wake;
    this.wake = [];
    w.forEach((f) => f());
    this.emit();
  }

  stop(): void {
    this.stopped = true;
    this.queue = [];
    for (const c of this.controllers.values()) c.abort();
    this.controllers.clear();
    for (const p of this.pools) p.terminate();
    this.pools = [];
    const w = this.wake;
    this.wake = [];
    w.forEach((f) => f());
    if (this.restTimer) clearTimeout(this.restTimer);
    this.restTimer = null;
    this.restUntil = 0;
    const rw = this.restWaiters;
    this.restWaiters = [];
    rw.forEach((f) => f());
  }

  /** Before each position: wait while the engines rest, and start a rest when the run has gone a full stretch without one. */
  private async restGate(): Promise<void> {
    const plan = this.o.rest;
    if (!plan || this.stopped) return;
    const now = Date.now();
    if (!this.restUntil && now - this.activeSince >= plan.everyMs) {
      this.restUntil = now + plan.forMs;
      this.restTimer = setTimeout(() => this.endRest(), plan.forMs);
      this.emit();
    }
    if (this.restUntil) await new Promise<void>((r) => this.restWaiters.push(r));
  }

  private endRest(): void {
    this.restUntil = 0;
    this.restTimer = null;
    this.activeSince = Date.now();
    const rw = this.restWaiters;
    this.restWaiters = [];
    rw.forEach((f) => f());
    this.emit();
  }

  private async loop(pool: EnginePool): Promise<void> {
    try {
      while (!this.stopped) {
        if (this.paused) {
          await new Promise<void>((r) => this.wake.push(r));
          continue;
        }
        const game = this.queue.shift();
        if (!game) break;
        const ctl = new AbortController();
        this.controllers.set(game.id, ctl);
        this.perGame.set(game.id, { done: 0, total: game.plyCount + 1, positions: game.plyCount + 1 });
        this.emit();
        // the engine time this game takes: its searches added up (the rests and the waiting are not counted)
        let gameMs = 0;
        let searches = 0;
        try {
          // A game sends all its positions at once and the pool queues them. Here they go to the engines no more at a
          // time than there are engines, in the same order, each through the rest gate first, so a rest really stops them.
          const slots = Math.max(1, this.perPool);
          let busy = 0;
          const waiting: (() => void)[] = [];
          const take = () => (busy < slots ? (busy++, Promise.resolve()) : new Promise<void>((r) => waiting.push(r)));
          const give = () => {
            const next = waiting.shift();
            if (next) next();
            else busy--;
          };
          const gated = {
            analyse: async (fen: string, opts: { nodes: number; multipv: number }) => {
              await take();
              try {
                await this.restGate();
                // stopped while waiting: nothing more goes to the engine
                if (this.stopped || ctl.signal.aborted) throw new Error('The run was stopped.');
                await pool.ready();
                const t0 = Date.now();
                const lines = await pool.analyse(fen, opts);
                gameMs += Date.now() - t0;
                searches++;
                return lines;
              } finally {
                give();
              }
            },
          };
          const a = await analyseGame(game, gated, {
            signal: ctl.signal,
            budgets: this.o.budgets,
            stamp: this.o.stamp,
            onProgress: (d, t) => {
              const g = this.perGame.get(game.id);
              if (!g) return;
              this.plannedPositions += Math.max(0, t - g.total);
              g.done = d;
              g.total = Math.max(g.total, t);
              this.emit();
            },
          });
          if (this.stopped) break;
          const timing = this.timingOf(a, gameMs, searches);
          this.ownMs += timing.ms;
          this.ownPositions += timing.positions;
          this.ownGames++;
          await this.o.onGameDone({ ...a, timing });
        } catch (e) {
          if (this.stopped) break;
          this.o.onError?.(game.id, e);
        } finally {
          const g = this.perGame.get(game.id);
          if (g) this.finishedPositions += g.total;
          this.perGame.delete(game.id);
          this.controllers.delete(game.id);
        }
        this.done++;
        this.emit();
      }
    } finally {
      if (!this.stopped && this.queue.length === 0 && this.controllers.size === 0) {
        // all work finished: release the engines
        for (const p of this.pools) p.terminate();
        this.pools = [];
      }
    }
  }

  /** What a finished game took and used. */
  private timingOf(a: GameAnalysis, ms: number, searches: number): AnalysisTiming {
    const b = this.o.budgets ?? { pass1Nodes: ENGINE.pass1Nodes, pass1Lines: ENGINE.pass1Lines, pass2Nodes: ENGINE.pass2Nodes, pass2Lines: ENGINE.pass2Lines };
    const c = this.o.choice ?? parseStamp(this.o.stamp ?? ENGINE.budgetVersion) ?? { engine: 'lite' as const, strength: 'standard' as const };
    return {
      ms: Math.round(ms),
      positions: a.moves.length + 1,
      searches,
      engine: c.engine,
      strength: c.strength,
      nodes: [b.pass1Nodes, b.pass2Nodes],
      lines: [b.pass1Lines, b.pass2Lines],
      engines: this.engines,
    };
  }

  /**
   * Time left: the game positions still to do, at this run's own pace (engine time per position) once a few games are
   * done, before that at this computer's saved pace (`msPerPosition`), spread over the engines, the longest game left
   * as a floor, plus the rest under way and the rests still to come. Undefined while no pace is known.
   */
  private timeLeft(): number | undefined {
    const rate = this.ownGames >= Math.min(ETA_MIN_GAMES, this.total) && this.ownPositions > 0
      ? this.ownMs / this.ownPositions
      : this.o.msPerPosition;
    if (!rate || !Number.isFinite(rate)) return undefined;
    let positions = 0;
    let longest = 0;
    for (const g of this.queue) {
      positions += g.plyCount + 1;
      longest = Math.max(longest, g.plyCount + 1);
    }
    for (const g of this.perGame.values()) {
      const left = g.positions * (1 - (g.total > 0 ? Math.min(1, g.done / g.total) : 0));
      positions += left;
      longest = Math.max(longest, left);
    }
    const work = Math.max((positions * rate) / Math.max(1, this.engines), (longest * rate) / Math.max(1, this.perPool));
    const now = Date.now();
    const plan = this.o.rest;
    if (!plan) return Math.round(work);
    const resting = this.restUntil ? Math.max(0, this.restUntil - now) : 0;
    const since = this.restUntil ? 0 : Math.max(0, (this.paused && this.pausedAt ? this.pausedAt : now) - this.activeSince);
    const rests = Math.floor((since + work) / plan.everyMs) * plan.forMs;
    return Math.round(work + resting + rests);
  }

  private emit(): void {
    let positionsDone = this.finishedPositions;
    for (const g of this.perGame.values()) positionsDone += g.done;
    const positionsTotal = Math.max(this.plannedPositions, positionsDone);
    const etaMs = this.timeLeft();
    this.o.onProgress({
      total: this.total,
      done: this.done,
      running: [...this.perGame.keys()],
      positionsDone,
      positionsTotal,
      startedAt: this.startedAt,
      etaMs,
      paused: this.paused,
      restingUntil: this.restUntil || undefined,
    });
  }
}
