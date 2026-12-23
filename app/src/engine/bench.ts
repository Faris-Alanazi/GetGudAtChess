import type { EngineKind } from './files';
import type { BenchResult } from './estimate';

/** The part of an engine pool the test uses (core/engine/pool.ts EnginePool fits). */
export interface BenchPool {
  ready(): Promise<void>;
  analyse(fen: string, o: { nodes: number; multipv: number }): Promise<unknown>;
  terminate(): void;
}

export interface BenchDeps {
  makePool(engine: EngineKind, size: number): BenchPool;
  now?: () => number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/** A small fixed set: two openings, two middle games, two endgames. */
export const BENCH_POSITIONS = [
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 8',
  'r2q1rk1/1b2bppp/p2ppn2/1p6/3NP3/1BN1B3/PPP2PPP/R2Q1RK1 w - - 0 12',
  '2r2rk1/pp3ppp/2n1b3/3p4/3P4/2N1BN2/PP3PPP/2R2RK1 b - - 3 17',
  '8/5pk1/6p1/3R4/5P2/6P1/r5K1/8 w - - 0 40',
  '8/8/4k3/3p4/3K4/4P3/8/8 w - - 0 50',
];

/** The Standard budgets (first look, deep look) and the single-engine test size. */
const FIRST = { nodes: 250_000, multipv: 2 };
const DEEP = { nodes: 1_000_000, multipv: 3 };
const ONE_NODES = 500_000;

const stopped = () => new Error('Test stopped.');
const repeat = (n: number) => Array.from({ length: n }, (_, i) => BENCH_POSITIONS[i % BENCH_POSITIONS.length]);

/**
 * "Test my computer": all engines together on first-look and deep-look positions, then one engine
 * alone with 1 and 5 lines. About 15 s with 15 full engines, less with Lite. Stoppable.
 */
export async function runBenchmark(engine: EngineKind, workers: number, deps: BenchDeps): Promise<BenchResult> {
  const now = deps.now ?? (() => performance.now());
  const n = Math.max(1, Math.floor(workers));
  const firstJobs = repeat(n * Math.max(4, Math.ceil(12 / n)));
  const deepJobs = repeat(n * Math.max(2, Math.ceil(6 / n)));
  const oneJobs = [1, 5].flatMap((lines) => BENCH_POSITIONS.slice(1, 3).map((fen) => ({ fen, lines })));
  const total = firstJobs.length + deepJobs.length + oneJobs.length;
  let done = 0;
  const pools: BenchPool[] = [];
  const onAbort = () => pools.forEach((p) => p.terminate());
  deps.signal?.addEventListener('abort', onAbort);
  const check = () => { if (deps.signal?.aborted) throw stopped(); };
  const tick = () => {
    done++;
    deps.onProgress?.(done, total);
    check();
  };
  const speed = async (pool: BenchPool, jobs: string[], o: { nodes: number; multipv: number }) => {
    const t0 = now();
    await Promise.all(jobs.map((fen) => pool.analyse(fen, o).then(tick)));
    return (jobs.length * o.nodes) / Math.max(1e-6, (now() - t0) / 1000);
  };
  try {
    check();
    const all = deps.makePool(engine, n);
    pools.push(all);
    await all.ready();
    check();
    const firstNps = await speed(all, firstJobs, FIRST);
    const deepNps = await speed(all, deepJobs, DEEP);
    all.terminate();
    const one = deps.makePool(engine, 1);
    pools.push(one);
    await one.ready();
    const oneNps: Record<number, number> = {};
    for (const lines of [1, 5]) {
      const t0 = now();
      for (const j of oneJobs.filter((x) => x.lines === lines)) {
        await one.analyse(j.fen, { nodes: ONE_NODES, multipv: lines });
        tick();
      }
      oneNps[lines] = (2 * ONE_NODES) / Math.max(1e-6, (now() - t0) / 1000);
    }
    one.terminate();
    return { engine, workers: n, at: Date.now(), firstNps, deepNps, oneNps, factor: 1 };
  } catch (e) {
    pools.forEach((p) => p.terminate());
    throw deps.signal?.aborted ? stopped() : e;
  } finally {
    deps.signal?.removeEventListener('abort', onAbort);
  }
}

const KEY = 'cc-engine-bench';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

function readAll(s: Store): Partial<Record<EngineKind, BenchResult>> {
  try {
    const v = JSON.parse(s.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Partial<Record<EngineKind, BenchResult>>) : {};
  } catch {
    return {};
  }
}

export function saveBench(s: Store, r: BenchResult): void {
  s.setItem(KEY, JSON.stringify({ ...readAll(s), [r.engine]: r }));
}

export function loadBench(s: Store, engine: EngineKind): BenchResult | null {
  const r = readAll(s)[engine];
  return r && typeof r.firstNps === 'number' && typeof r.deepNps === 'number' ? r : null;
}
