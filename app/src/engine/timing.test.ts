import { describe, expect, it } from 'vitest';
import type { AnalysisTiming } from '../contracts/types';
import {
  estimateRun, paceFor, paceFromStamps, paceFromTimings, rescale, restMs, runMs, speedShare, timingsFor, type SavedLike,
} from './timing';
import type { BenchResult } from './estimate';

const REST = { everyMs: 60 * 60_000, forMs: 5 * 60_000 };
const t = (o: Partial<AnalysisTiming>): AnalysisTiming => ({
  ms: 60_000, positions: 60, searches: 80, engine: 'full', strength: 'maximum',
  nodes: [4_000_000, 16_000_000], lines: [2, 3], engines: 12, ...o,
});

describe('engines share the computer', () => {
  it('each engine keeps its full speed up to one per physical core, then pairs share a core', () => {
    expect(speedShare(1, 16)).toBe(1);
    expect(speedShare(8, 16)).toBe(1);
    expect(speedShare(12, 16)).toBeCloseTo((8 + 4 * 0.25) / 12);
    expect(speedShare(16, 16)).toBeCloseTo(10 / 16);
    // never more engines than cores
    expect(speedShare(40, 16)).toBe(speedShare(16, 16));
  });
  it('a pace measured with 4 engines is slower per engine with 12', () => {
    expect(rescale(1000, 4, 12, 16)).toBeCloseTo(1000 / 0.75);
    expect(rescale(1000, 12, 12, 16)).toBe(1000);
  });
});

describe('the pace from saved timings', () => {
  it('reads timings of the same engine and strength, whatever the grading lines (same nodes, same time)', () => {
    const saved = [
      { timing: t({}) }, { timing: t({ engine: 'lite' }) }, { timing: t({ strength: 'deep' }) },
      { timing: t({ lines: [5, 5] }) }, {}, { timing: t({ ms: 0 }) },
    ];
    expect(timingsFor(saved, { engine: 'full', strength: 'maximum' })).toHaveLength(2);
  });
  it('weights by positions and prefers timings made with the same number of engines', () => {
    const list = [t({ ms: 60_000, positions: 60 }), t({ ms: 30_000, positions: 20 }), t({ ms: 90_000, positions: 90 }), t({ ms: 1, positions: 1, engines: 1 })];
    // three timings with 12 engines: those alone, 180 s over 170 positions
    expect(paceFromTimings(list, 12, 16)?.msPerPosition).toBeCloseTo(180_000 / 170);
    expect(paceFromTimings(list, 12, 16)?.games).toBe(3);
    // asked for 4 engines: every timing, each brought to 4 engines (12 engines ran at 0.75 of full speed)
    const p = paceFromTimings(list, 4, 16)!;
    expect(p.games).toBe(4);
    expect(p.msPerPosition).toBeCloseTo((180_000 * 0.75 + 1) / 171);
    expect(paceFromTimings([], 4, 16)).toBeNull();
  });
});

describe('the pace of a past run from when its games were saved', () => {
  const MIN = 60_000;
  it('uses the biggest sitting, leaves out the first game and takes the rests off', () => {
    // a sitting of 7 games, one every 10 minutes (60 min), 100 positions each: 600 positions in 60 minutes
    const run = Array.from({ length: 7 }, (_, i) => ({ at: 1_000_000 + i * 10 * MIN, positions: 100 }));
    // a lone game a day later is another sitting, too small to count
    const lone = [{ at: 1_000_000 + 24 * 60 * MIN, positions: 50 }];
    expect(paceFromStamps([...lone, ...run], REST)).toEqual({ wallMsPerPosition: (60 * MIN) / 600, games: 7 });
    // the same run over 65 minutes with its 5-minute rest: the same pace
    const rested = run.map((x, i) => ({ ...x, at: x.at + (i >= 4 ? 5 * MIN : 0) }));
    expect(paceFromStamps(rested, REST)?.wallMsPerPosition).toBeCloseTo((60 * MIN) / 600);
  });
  it('needs a few games in one sitting', () => {
    const run = Array.from({ length: 5 }, (_, i) => ({ at: 1_000_000 + i * MIN, positions: 100 }));
    expect(paceFromStamps(run, REST)).toBeNull();
    // a gap longer than a rest and half an hour splits a sitting
    const split = Array.from({ length: 8 }, (_, i) => ({ at: 1_000_000 + i * MIN + (i >= 4 ? 40 * MIN : 0), positions: 100 }));
    expect(paceFromStamps(split, REST)).toBeNull();
  });
  it('leaves out the first game of every engine: they all started at the unknown start', () => {
    // 3 engines, a game of 100 positions every 10 minutes each: 4 waves of 3 games, saved at 10, 20, 30 and 40 minutes
    const waves = Array.from({ length: 12 }, (_, i) => ({ at: 1_000_000 + (1 + Math.floor(i / 3)) * 10 * MIN, positions: 100 }));
    // the last 9 games in the 30 minutes after the first wave: 2 s a position with the 3 engines together
    expect(paceFromStamps(waves, REST, 3)).toEqual({ wallMsPerPosition: 2000, games: 12 });
    // leaving out only the first game would count 1100 positions in those 30 minutes: too fast
    expect(paceFromStamps(waves, REST)?.wallMsPerPosition).toBeLessThan(1700);
  });
});

describe('a run\'s time', () => {
  it('adds a 5-minute rest after every full hour of work', () => {
    expect(restMs(59 * 60_000, REST)).toBe(0);
    expect(restMs(60 * 60_000, REST)).toBe(0);
    expect(restMs(61 * 60_000, REST)).toBe(5 * 60_000);
    expect(restMs(150 * 60_000, REST)).toBe(10 * 60_000);
    expect(restMs(150 * 60_000, undefined)).toBe(0);
  });
  it('spreads the games over the engines; one game gets all of them; the longest game is a floor', () => {
    expect(runMs([101], 1000, 4)).toBe(101 * 1000 / 4);
    expect(runMs([50, 50, 50, 50], 1000, 2)).toBe(100_000);
    // one long game among short ones: it alone takes longer than the share
    expect(runMs([300, 10, 10], 1000, 3)).toBe(300_000);
    expect(runMs([], 1000, 3)).toBe(0);
    expect(runMs(Array(1000).fill(100), 1000, 10, REST)).toBe(10_000_000 + restMs(10_000_000, REST));
  });
});

describe('the best pace there is', () => {
  const stamp = 'sf19-full-4m-16m-v2';
  const base = { engine: 'full' as const, strength: 'maximum' as const, stamp, engines: 12, autoEngines: 12, cores: 16, rest: REST };
  const old = (n: number): SavedLike[] => Array.from({ length: n }, (_, i) => ({
    budgetVersion: stamp, analysedAt: 1_000_000 + i * 60_000, moves: Array(59),
  }));
  it('saved timings of three games or more come first', () => {
    const saved: SavedLike[] = [...old(10), ...[1, 2, 3].map(() => ({ budgetVersion: stamp, analysedAt: 1, moves: [], timing: t({ ms: 120_000, positions: 60 }) }))];
    expect(paceFor({ ...base, saved })).toEqual({ msPerPosition: 2000, games: 3, from: 'timings' });
  });
  it('then a past run without timings: its wall pace times the engines it is taken to have used', () => {
    // 20 games, one a minute, 60 positions each; the first 12 (one per engine) are left out:
    // 8 games after them, 480 positions in 8 minutes, all 12 engines together
    const p = paceFor({ ...base, saved: old(20) })!;
    expect(p.from).toBe('stamps');
    expect(p.msPerPosition).toBeCloseTo(((8 * 60_000) / 480) * 12);
    // too few games after the first 12
    expect(paceFor({ ...base, saved: old(16) })).toBeNull();
    // the past run's rests are its own: switching today's rest off does not change its pace
    expect(paceFor({ ...base, rest: undefined, saved: old(20) })?.msPerPosition).toBeCloseTo(p.msPerPosition);
    // another stamp (Lite, another grading) does not count
    expect(paceFor({ ...base, stamp: 'sf19-full-4m-16m-v3', saved: old(20) })).toBeNull();
    // 5 grading lines search the same nodes: the same run's pace counts
    expect(paceFor({ ...base, stamp: 'sf19-full-4m-16m-l5-v2', saved: old(20) })?.msPerPosition).toBeCloseTo(p.msPerPosition);
  });
  it('then one or two saved timings, then nothing', () => {
    const saved: SavedLike[] = [{ budgetVersion: stamp, analysedAt: 1, moves: [], timing: t({ ms: 30_000, positions: 60 }) }];
    expect(paceFor({ ...base, saved })?.msPerPosition).toBe(500);
    expect(paceFor({ ...base, saved: [] })).toBeNull();
  });
  it('estimates from the pace, else from "Test my computer" brought to the number of engines', () => {
    const saved: SavedLike[] = [1, 2, 3].map(() => ({ budgetVersion: stamp, analysedAt: 1, moves: [], timing: t({ ms: 120_000, positions: 60 }) }));
    expect(estimateRun({ ...base, saved, positions: [61, 61] })).toEqual({ ms: (122 * 2000) / 2 / 6, from: 'timings' });
    const bench: BenchResult = { engine: 'full', workers: 4, at: 1, firstNps: 4e6, deepNps: 4e6, oneNps: { 1: 1e6, 5: 1e6 }, factor: 1 };
    const counts = { games: 1, positions: 100, deep: 0 };
    const at4 = estimateRun({ ...base, engines: 4, saved: [], positions: [100], bench, benchCounts: counts })!;
    expect(at4).toEqual({ ms: 100_000, from: 'test' });
    // 8 engines: twice the speed of 4 (one engine per physical core)
    expect(estimateRun({ ...base, engines: 8, saved: [], positions: [100], bench, benchCounts: counts })!.ms).toBeCloseTo(50_000);
    expect(estimateRun({ ...base, saved: [], positions: [100] })).toBeNull();
  });
});
