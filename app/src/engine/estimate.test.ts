import { describe, expect, it } from 'vitest';
import { allGamesSeconds, formatDuration, gameSeconds, gameStats, positionSeconds, type BenchResult } from './estimate';

const bench: BenchResult = {
  engine: 'lite', workers: 15, at: 1, factor: 1,
  firstNps: 8_000_000,   // all engines together, first look
  deepNps: 8_000_000,    // all engines together, deep look
  oneNps: { 1: 800_000, 5: 800_000 },
};

describe('time estimates', () => {
  it('one position on one engine: nodes / speed, per line count', () => {
    expect(positionSeconds(bench, 'standard', 1)).toBeCloseTo(1.25);         // deep look 1M at 800k/s
    expect(positionSeconds(bench, 'maximum', 5)).toBeCloseTo(20);
    expect(positionSeconds({ ...bench, oneNps: { 1: 800_000, 5: 400_000 } }, 'standard', 3)).toBeCloseTo(1.875);  // between 1 and 5 lines
  });
  it('one game: its positions at the first look plus its deep looks, all engines', () => {
    // 60 x 250k / 8M = 1.875 s, 20 x 1M / 8M = 2.5 s
    expect(gameSeconds(bench, 'standard', { positions: 60, deep: 20 })).toBeCloseTo(4.375);
    expect(gameSeconds(bench, 'fast', { positions: 60, deep: 20 })).toBeCloseTo(4.375 / 4);
    expect(gameSeconds({ ...bench, factor: 2 }, 'standard', { positions: 60, deep: 20 })).toBeCloseTo(8.75);
  });
  it('all games: the real counts', () => {
    expect(allGamesSeconds(bench, 'deep', { games: 10, positions: 600, deep: 200 })).toBeCloseTo(4.375 * 10 * 4);
  });
  it('counts the saved games: real positions and deep looks, an estimate for games never analysed', () => {
    const games = [{ id: 'a', plyCount: 40 }, { id: 'b', plyCount: 59 }, { id: 'c', plyCount: 0 }];
    const analyses = { a: { moves: [{ deep: true }, { deep: false }, { deep: true }, {}] } };
    const s = gameStats(games, analyses);
    expect(s.games).toBe(2);
    expect(s.positions).toBe(5 + 60);
    expect(s.deep).toBe(2 + Math.round(60 * 0.38));
  });
  it('says a duration in a few characters', () => {
    expect(formatDuration(0.16)).toBe('0.2 s');
    expect(formatDuration(13.4)).toBe('13 s');
    expect(formatDuration(75)).toBe('1 min');
    expect(formatDuration(150)).toBe('3 min');
    expect(formatDuration(4300)).toBe('1 h 12 min');
    expect(formatDuration(30 * 3600)).toBe('30 h');
    expect(formatDuration(6 * 3600 - 10)).toBe('6 h');
    expect(formatDuration(3600 + 59 * 60 + 50)).toBe('2 h');
  });
});
