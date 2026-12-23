import { describe, expect, it } from 'vitest';
import type { RushRun } from '../../rush/types';
import type { Trainer } from '../../trainer/types';
import { bestWords, homeWords, levelWords, nothingWords, rushRows, whyNot } from './pageWords';

const NOTHING: Trainer['ready'] = { mistakes: 0, mistakesWaiting: 0, safe: 0, safeWaiting: 0, look: false, puzzles: 0 };
const READY: Trainer['ready'] = { ...NOTHING, mistakes: 1240, safe: 84, look: true, puzzles: 51000 };

describe('why a kind of practice cannot start yet', () => {
  it('the engine is still at work, or the puzzles are missing', () => {
    expect(whyNot('safe', { ...READY, safe: 0, safeWaiting: 120 })).toBe('The engine is still checking 120 positions');
    expect(whyNot('mistakes', { ...READY, mistakes: 0, mistakesWaiting: 1 })).toBe('The engine is still checking 1 position');
    expect(whyNot('puzzles', NOTHING)).toBe('The puzzles are not on this computer yet');
  });
  it('no analysed game at all, or analysed games with nothing waiting: two different things', () => {
    for (const p of ['mistakes', 'safe', 'look'] as const) expect(whyNot(p, NOTHING), p).toBe('Your games are not analysed yet');
    for (const p of ['mistakes', 'safe'] as const) expect(whyNot(p, { ...NOTHING, look: true }), p).toBe('Nothing is ready now');
    for (const p of ['mistakes', 'puzzles', 'safe', 'look', 'rush'] as const) expect(whyNot(p, READY), p).toBe('');
  });
  it('the same words when a session has nothing to ask', () => {
    expect(nothingWords('safe', { ...NOTHING, safeWaiting: 7 })).toBe('The engine is still checking 7 positions.');
    expect(nothingWords('look', NOTHING)).toBe('Your games are not analysed yet.');
    // the page's own title already says that there is nothing to ask: not a second time
    expect(nothingWords('today', NOTHING)).toBe('');
    expect(nothingWords('safe', { ...NOTHING, look: true })).toBe('');
  });
});

it('the way out of a session leads to the page it was chosen on', () => {
  expect(homeWords('today')).toBe('Back to Train');
  expect(homeWords('mistakes')).toBe('Back to Train');
  expect(homeWords('rush')).toBe('Back to Puzzle rush');
});

it('his level is only said once enough answers stand behind it', () => {
  expect(levelWords({ rating: 1182.4, sd: 61.7, n: 40 })).toEqual({ rating: '1,180', give: 'give or take 60', missing: 0 });
  expect(levelWords({ rating: 1100, sd: 300, n: 0 }).missing).toBe(20);
  expect(levelWords({ rating: 1100, sd: 140, n: 19 }).missing).toBe(1);
});

describe('Puzzle rush', () => {
  const now = new Date(2026, 11, 23, 9, 0).getTime();
  const run = (day: number, score: number, over: Partial<RushRun> = {}): RushRun => ({
    id: `r${day}-${score}`, at: new Date(2026, 11, day, 8, 0).getTime(), mode: 'clock5', focus: [], score, strikes: 3, ms: 1000, items: [], start: 800, ...over,
  });
  it('his best on each clock', () => {
    const runs = [run(23, 12), run(22, 9, { mode: 'clock3' }), run(21, 31, { mode: 'noclock' }), run(20, 14)];
    expect(bestWords(runs, 'clock5')).toBe('Best 14');
    expect(bestWords(runs, 'clock3')).toBe('Best 9');
    expect(bestWords(runs, 'noclock')).toBe('Best 31');
    expect(bestWords([], 'clock5')).toBe('No best yet');
  });
  it('the last five: when, on which clock, how many, and how hard the puzzles got', () => {
    const rows = rushRows([run(23, 12), run(22, 9, { mode: 'noclock' }), run(3, 4), run(2, 1), run(1, 1), run(1, 2)], now);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ when: 'Today', clock: '5 minutes', score: 12, got: '1,220' });
    expect(rows[1]).toMatchObject({ when: 'Yesterday', clock: 'No clock', score: 9 });
    expect(rows[2].when).toMatch(/3/);
  });
  it('a run from before the new rules counts nowhere: it began at the easiest puzzles, so its score is another race', () => {
    const old = [run(23, 12), run(20, 30, { start: undefined })];
    expect(rushRows(old, now).map((r) => r.score)).toEqual([12]);
    expect(bestWords(old, 'clock5')).toBe('Best 12');
    expect(bestWords([run(20, 30, { start: undefined })], 'clock5')).toBe('No best yet');
  });
});
