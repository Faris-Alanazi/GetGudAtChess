import { describe, expect, it } from 'vitest';
import { BENCH_POSITIONS, loadBench, runBenchmark, saveBench, type BenchPool } from './bench';

/** A fake pool: every search takes nodes / speed seconds of a fake clock; the clock reads the latest finish. */
function fakePools(speedPerEngine: number) {
  let latest = 0;
  let lastNow = 0;
  const made: number[] = [];
  const makePool = (_engine: 'lite' | 'full', size: number): BenchPool => {
    made.push(size);
    const busyUntil = Array(size).fill(0) as number[];
    return {
      ready: async () => {},
      analyse: async (_fen, o) => {
        const i = busyUntil.indexOf(Math.min(...busyUntil));
        busyUntil[i] = Math.max(busyUntil[i], lastNow) + o.nodes / speedPerEngine;
        latest = Math.max(latest, busyUntil[i]);
        return [];
      },
      terminate: () => {},
    };
  };
  return { makePool, made, now: () => { lastNow = latest; return latest * 1000; } };
}

describe('Test my computer', () => {
  it('has opening, middle game and endgame positions', () => {
    expect(BENCH_POSITIONS.length).toBeGreaterThanOrEqual(6);
  });
  it('measures all engines together and one engine alone', async () => {
    const f = fakePools(500_000);
    const steps: number[] = [];
    const r = await runBenchmark('full', 4, { makePool: f.makePool, now: f.now, onProgress: (d) => steps.push(d) });
    expect(f.made).toEqual([4, 1]);
    expect(r.engine).toBe('full');
    expect(r.workers).toBe(4);
    expect(r.firstNps).toBeCloseTo(2_000_000, -4);
    expect(r.deepNps).toBeCloseTo(2_000_000, -4);
    expect(r.oneNps[1]).toBeCloseTo(500_000, -3);
    expect(r.oneNps[5]).toBeCloseTo(500_000, -3);
    expect(r.factor).toBe(1);
    expect(steps.length).toBeGreaterThan(3);
  });
  it('can be stopped', async () => {
    const f = fakePools(500_000);
    const ctl = new AbortController();
    const p = runBenchmark('lite', 2, { makePool: f.makePool, now: f.now, signal: ctl.signal, onProgress: () => ctl.abort() });
    await expect(p).rejects.toThrow(/stopped/i);
  });
  it('saves the result per engine', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const r = { engine: 'full' as const, workers: 4, at: 5, firstNps: 1, deepNps: 2, oneNps: { 1: 3, 5: 4 }, factor: 1 };
    saveBench(storage, r);
    expect(loadBench(storage, 'full')).toEqual(r);
    expect(loadBench(storage, 'lite')).toBeNull();
    mem.set('cc-engine-bench', '{broken');
    expect(loadBench(storage, 'full')).toBeNull();
  });
});
