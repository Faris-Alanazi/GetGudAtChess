import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisRunner, type RunnerProgress } from './runner';
import type { EnginePool } from './engine/pool';
import type { GameAnalysis, GameRecord } from '../contracts/types';

const game = (id: string): GameRecord => ({
  id, pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 1-0', plyCount: 8, playedAt: 1, playerColor: 'white',
} as unknown as GameRecord);

/** Stand-in engines: each search takes 100 ms; the sizes asked for and the searches running at once are noted. */
function pools(note: { sizes: number[]; running: number; most: number }) {
  return (_url: string | undefined, size: number) => {
    note.sizes.push(size);
    return {
      size, ready: async () => {}, terminate: () => {},
      analyse: async () => {
        note.running++;
        note.most = Math.max(note.most, note.running);
        await new Promise((r) => setTimeout(r, 100));
        note.running--;
        return [];
      },
    } as unknown as EnginePool;
  };
}

describe('every analysed game saves the real time it took', () => {
  afterEach(() => vi.useRealTimers());

  it('saves the engine time, the positions and what was used, without the rest', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const done: GameAnalysis[] = [];
    const r = new AnalysisRunner({
      workers: 1, makePool: pools(note), rest: { everyMs: 1000, forMs: 5000 },
      budgets: { pass1Nodes: 1_000_000, pass1Lines: 2, pass2Nodes: 4_000_000, pass2Lines: 3 },
      stamp: 'sf19-full-1m-4m-v2', choice: { engine: 'full', strength: 'deep' },
      onGameDone: (a) => { done.push(a); }, onProgress: () => {},
    });
    r.start([game('a'), game('b')]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toHaveLength(2);
    // 9 positions of 100 ms each; the 5 s rest in the middle of the second game is not engine time
    for (const a of done) {
      expect(a.timing).toEqual({
        ms: 900, positions: 9, searches: 9, engine: 'full', strength: 'deep',
        nodes: [1_000_000, 4_000_000], lines: [2, 3], engines: 1,
      });
    }
  });

  it('reads the engine and strength from the stamp when the run does not say', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const done: GameAnalysis[] = [];
    const r = new AnalysisRunner({
      workers: 1, makePool: pools(note), stamp: 'sf19-lite-62.5k-250k-v2',
      budgets: { pass1Nodes: 62_500, pass1Lines: 2, pass2Nodes: 250_000, pass2Lines: 3 },
      onGameDone: (a) => { done.push(a); }, onProgress: () => {},
    });
    r.start([game('a')]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done[0].timing).toMatchObject({ engine: 'lite', strength: 'fast' });
  });
});

describe('fewer games than engines', () => {
  afterEach(() => vi.useRealTimers());

  it('one game gets every engine, and they search at the same time', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const done: GameAnalysis[] = [];
    const r = new AnalysisRunner({ workers: 4, makePool: pools(note), onGameDone: (a) => { done.push(a); }, onProgress: () => {} });
    r.start([game('a')]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(note.sizes).toEqual([4]);
    expect(note.most).toBe(4);
    expect(done[0].timing?.engines).toBe(4);
    // 9 searches of 100 ms on 4 engines: 3 rounds
    expect(done[0].timing?.ms).toBe(900);
  });

  it('two games on five engines: two engines each', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const r = new AnalysisRunner({ workers: 5, makePool: pools(note), onGameDone: () => {}, onProgress: () => {} });
    r.start([game('a'), game('b')]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(note.sizes).toEqual([2, 2]);
    expect(note.most).toBe(4);
  });

  it('a rest still stops every engine of a shared game', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const progress: RunnerProgress[] = [];
    const r = new AnalysisRunner({
      workers: 3, makePool: pools(note), rest: { everyMs: 150, forMs: 60_000 },
      onGameDone: () => {}, onProgress: (p) => progress.push(p),
    });
    r.start([game('a')]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(progress.some((p) => p.restingUntil)).toBe(true);
    expect(note.running).toBe(0);
    r.stop();
  });
});

describe('time left', () => {
  afterEach(() => vi.useRealTimers());

  it('is known from the start with a saved pace, and counts the rests to come', async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const progress: RunnerProgress[] = [];
    const r = new AnalysisRunner({
      workers: 1, makePool: pools(note), msPerPosition: 100,
      onGameDone: () => {}, onProgress: (p) => progress.push(p),
    });
    r.start([game('a'), game('b')]);
    // 18 positions at 100 ms on one engine
    expect(progress[0].etaMs).toBe(1800);
    const rested = new AnalysisRunner({
      workers: 1, makePool: pools(note), msPerPosition: 100, rest: { everyMs: 1000, forMs: 5000 },
      onGameDone: () => {}, onProgress: (p) => progress.push(p),
    });
    rested.start([game('a'), game('b')]);
    expect(progress[progress.length - 1].etaMs).toBe(1800 + 5000);
    r.stop();
    rested.stop();
  });

  it("waits for a few games without a saved pace, then uses the run's own", async () => {
    vi.useFakeTimers();
    const note = { sizes: [] as number[], running: 0, most: 0 };
    const progress: RunnerProgress[] = [];
    const r = new AnalysisRunner({ workers: 1, makePool: pools(note), onGameDone: () => {}, onProgress: (p) => progress.push(p) });
    r.start([game('a'), game('b'), game('c'), game('d')]);
    expect(progress[0].etaMs).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2750);
    const p = progress[progress.length - 1];
    expect(p.done).toBe(3);
    // one game left, 9 positions at the run's own 100 ms a position
    expect(p.etaMs).toBeGreaterThan(0);
    expect(p.etaMs).toBeLessThanOrEqual(900);
    r.stop();
  });
});
