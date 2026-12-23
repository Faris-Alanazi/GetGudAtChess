import type { EngineLine } from '../../contracts/types';
import { ENGINE } from '../../contracts/config';
import { load } from '../board';
import { UciSession, toEngineLines } from './uci';

interface Job {
  fen: string;
  opts: { nodes: number; multipv: number };
  resolve: (l: EngineLine[]) => void;
  reject: (e: unknown) => void;
}

interface Slot { worker: Worker; session: UciSession; busy: boolean; current?: Job }

/** The part of a Web Worker the pool uses (lets tests pass a fake). */
export type EngineWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

export interface EnginePoolOptions {
  /** How long an engine may take to start before giving up (default 15 seconds). */
  startTimeoutMs?: number;
  createWorker?: (url: string) => EngineWorker;
}

export const ENGINE_START_TIMEOUT_MS = 15_000;

/** A set of Stockfish Web Workers that analyse positions from one shared queue. */
export class EnginePool {
  readonly size: number;
  private readonly workerUrl: string;
  private readonly startTimeoutMs: number;
  private readonly createWorker: (url: string) => EngineWorker;
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private readyPromise: Promise<void> | null = null;
  private dead = false;

  constructor(size: number, workerUrl: string = ENGINE.workerUrl, opts: EnginePoolOptions = {}) {
    this.size = Math.max(1, Math.floor(size));
    this.workerUrl = workerUrl;
    this.startTimeoutMs = opts.startTimeoutMs ?? ENGINE_START_TIMEOUT_MS;
    this.createWorker = opts.createWorker ?? ((url) => new Worker(url));
  }

  /**
   * Start the engines. Fails with a clear error when an engine cannot load or does not answer
   * within the time limit (instead of waiting forever); a later call tries again.
   */
  ready(): Promise<void> {
    if (!this.readyPromise) {
      const started: Slot[] = [];
      const attempt = Promise.all(
        Array.from({ length: this.size }, () => this.startOne(started)),
      ).then(() => undefined);
      this.readyPromise = attempt.catch((e: unknown) => {
        for (const s of started) {
          try { s.worker.terminate(); } catch { /* already gone */ }
        }
        this.slots = this.slots.filter((s) => !started.includes(s));
        this.readyPromise = null;
        throw e;
      });
    }
    return this.readyPromise;
  }

  private startOne(started: Slot[]): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new Error(`The engine could not start: no answer after ${Math.round(this.startTimeoutMs / 1000)} seconds.`)),
        this.startTimeoutMs,
      );
      let worker: EngineWorker;
      try {
        worker = this.createWorker(this.workerUrl);
      } catch (e) {
        finish(new Error(`The engine could not start: ${e instanceof Error ? e.message : String(e)}`));
        return;
      }
      const session = new UciSession((cmd) => worker.postMessage(cmd));
      worker.onmessage = (ev: MessageEvent) => session.receive(String(ev.data));
      const slot: Slot = { worker: worker as Worker, session, busy: false };
      worker.onerror = (ev: ErrorEvent) => {
        const err = new Error(`Engine error: ${ev?.message || 'unknown'}`);
        finish(new Error(`The engine could not start: ${ev?.message || 'the engine file did not load'}`));
        this.fail(slot, err);
      };
      started.push(slot);
      this.slots.push(slot);
      session.init().then(() => finish(), (e: unknown) => finish(e instanceof Error ? e : new Error(String(e))));
    });
  }

  /** Analyse one position. A position with no legal moves gives [] without asking the engine. */
  async analyse(fen: string, opts: { nodes: number; multipv: number }): Promise<EngineLine[]> {
    if (this.dead) throw new Error('The engine was stopped.');
    const chess = load(fen);
    if (!chess) throw new Error(`Bad position: ${fen}`);
    if (chess.moves().length === 0) return [];
    await this.ready();
    return new Promise<EngineLine[]>((resolve, reject) => {
      this.queue.push({ fen, opts, resolve, reject });
      this.pump();
    });
  }

  private pump(): void {
    for (const slot of this.slots) {
      if (slot.busy || this.queue.length === 0 || this.dead) continue;
      const job = this.queue.shift()!;
      slot.busy = true;
      slot.current = job;
      slot.session
        .search(job.fen, job.opts.nodes, job.opts.multipv)
        .then((raw) => job.resolve(toEngineLines(job.fen, raw)), job.reject)
        .finally(() => {
          slot.busy = false;
          slot.current = undefined;
          this.pump();
        });
    }
  }

  private fail(slot: Slot, e: unknown): void {
    slot.current?.reject(e);
    slot.current = undefined;
  }

  terminate(): void {
    this.dead = true;
    for (const s of this.slots) {
      s.current?.reject(new Error('The engine was stopped.'));
      s.worker.terminate();
    }
    for (const j of this.queue) j.reject(new Error('The engine was stopped.'));
    this.queue = [];
    this.slots = [];
  }
}
