import { describe, expect, it } from 'vitest';
import { isAnalysed, recheckGames, waitingGamesFor } from './recheck';

const g = (id: string, playedAt: number, plyCount = 40) => ({ id, playedAt, plyCount });
const a = (budgetVersion: string) => ({ budgetVersion });
const LITE = 'sf19-lite-250k-1m-v2';
const FULL = 'sf19-full-250k-1m-v2';

describe('which games wait, which are re-checked', () => {
  it('a game analysed with any engine or strength of the current grading keeps its marks', () => {
    expect(isAnalysed(a(LITE), 'v2')).toBe(true);
    expect(isAnalysed(a(FULL), 'v2')).toBe(true);
    expect(isAnalysed(a('sf19-lite-250k-1m-v1'), 'v2')).toBe(false);
    expect(isAnalysed(undefined, 'v2')).toBe(false);
  });
  it('waiting: never analysed or an older grading, newest first, games without moves skipped', () => {
    const games = [g('old', 1), g('new', 3), g('mid', 2), g('empty', 4, 0), g('done', 5)];
    const an = { old: a('sf19-lite-250k-1m-v1'), done: a(FULL) };
    expect(waitingGamesFor(games, an, FULL).map((x) => x.id)).toEqual(['new', 'mid', 'old']);
  });
  it('re-check all: every game whose stamp differs from the chosen one, newest first', () => {
    const games = [g('a', 1), g('b', 2), g('c', 3), g('d', 4, 0)];
    const an = { a: a(LITE), b: a(FULL), c: a('sf19-lite-250k-1m-v1') };
    expect(recheckGames(games, an, FULL).map((x) => x.id)).toEqual(['c', 'a']);
    expect(recheckGames(games, an, LITE).map((x) => x.id)).toEqual(['c', 'b']);
  });
  it('the waiting stamp check never depends on engine or strength', () => {
    const games = [g('a', 1)];
    expect(waitingGamesFor(games, { a: a(LITE) }, FULL)).toEqual([]);
  });
});
