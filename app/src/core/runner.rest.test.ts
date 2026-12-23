import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisRunner, type RunnerProgress } from './runner';
import type { EnginePool } from './engine/pool';
import type { GameAnalysis, GameRecord } from '../contracts/types';

const game = (id: string): GameRecord => ({
  id, pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 1-0', plyCount: 8, playedAt: 1, playerColor: 'white',
} as unknown as GameRecord);

/** A stand-in engine: each position takes 100 ms; the time of every search is noted. */
function timedPools(calls: number[]) {
  return () => ({
    size: 1, ready: async () => {}, terminate: () => {},
    analyse: async () => {
      calls.push(Date.now());
      await new Promise((r) => setTimeout(r, 100));
      return [];
    },
  }) as unknown as EnginePool;
}

const gapsOf = (calls: number[]) => calls.slice(1).map((t, i) => t - calls[i]);

describe('long runs rest the computer', () => {
  afterEach(() => vi.useRealTimers());

  it('after a full stretch of work the engines wait out the rest, then finish every game', async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const progress: RunnerProgress[] = [];
    const done: GameAnalysis[] = [];
    const r = new AnalysisRunner({
      workers: 1, makePool: timedPools(calls), rest: { everyMs: 1000, forMs: 5000 },
      onGameDone: (a) => { done.push(a); }, onProgress: (p) => progress.push(p),
    });
    r.start([game('a'), game('b')]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(done.map((a) => a.gameId)).toEqual(['a', 'b']);
    // at least one rest: no search for the whole rest, and only after a full stretch of work
    const gaps = gapsOf(calls);
    expect(Math.max(...gaps)).toBeGreaterThanOrEqual(5000);
    const firstRest = gaps.findIndex((g) => g >= 5000);
    expect(calls[firstRest] - calls[0]).toBeGreaterThanOrEqual(900);
    // the page is told when the engines carry on, and told again when they do
    const resting = progress.filter((p) => p.restingUntil);
    expect(resting.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1].restingUntil).toBeUndefined();
  });

  it('a run without a rest plan never waits', async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const done: GameAnalysis[] = [];
    const r = new AnalysisRunner({ workers: 1, makePool: timedPools(calls), onGameDone: (a) => { done.push(a); }, onProgress: () => {} });
    r.start([game('a'), game('b')]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(done).toHaveLength(2);
    expect(Math.max(...gapsOf(calls))).toBeLessThan(1000);
  });

  it('stopping during a rest ends the run at once: no more searches', async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const progress: RunnerProgress[] = [];
    const r = new AnalysisRunner({
      workers: 2, makePool: timedPools(calls), rest: { everyMs: 500, forMs: 60_000 },
      onGameDone: () => {}, onProgress: (p) => progress.push(p),
    });
    r.start([game('a'), game('b'), game('c')]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(progress.some((p) => p.restingUntil)).toBe(true);
    const before = calls.length;
    r.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls.length).toBe(before);
  });
});
