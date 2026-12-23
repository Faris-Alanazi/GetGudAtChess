import { describe, expect, it } from 'vitest';
import { seeded } from '../rush/picker';
import type { RushItem, RushRun, RushTheme } from '../rush/types';
import { LEVEL, levelOf, practiceRating, ratedAnswers, themeLevelOf, themeLevels, type RatedAnswer } from './level';
import type { TrainerAnswer } from './types';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-22T20:00:00');
const answer = (p: Partial<RatedAnswer> = {}): RatedAnswer => ({ itemId: `li:${Math.random()}`, at: NOW, ok: true, rating: 1100, themes: ['fork'], ...p });

/** The chance that someone of this level solves a puzzle of this rating: the formula level.ts works back from. */
const rightChance = (level: number, rating: number): number => 1 / (1 + 10 ** ((rating - level) / 400));

/** A made-up player who solves by the same formula, given puzzles the way practice picks them (aimed at about 80% right). */
function play(real: number, n: number, rng: () => number, opts: { from?: RatedAnswer[]; perDay?: number; now?: number; chance?: (rating: number) => number } = {}): RatedAnswer[] {
  const all = [...(opts.from ?? [])];
  const start = opts.now ?? NOW;
  for (let i = 0; i < n; i++) {
    const at = start + Math.floor(i / (opts.perDay ?? 20)) * DAY;
    const rating = practiceRating(levelOf(all, at).rating, rng);
    const p = opts.chance ? opts.chance(rating) : rightChance(real, rating);
    all.push(answer({ itemId: `li:${real}-${all.length}`, at, rating, ok: rng() < p }));
  }
  return all;
}

it('practice picks puzzles he solves about four times out of five', () => {
  expect(rightChance(1200, 1200 - LEVEL.practiceUnder)).toBeCloseTo(0.8, 2);
});

describe('his level', () => {
  it('without answers: 1100, give or take 300', () => {
    const l = levelOf([], NOW);
    expect(l.n).toBe(0);
    expect(l.rating).toBe(1100);
    expect(l.sd).toBeGreaterThan(290);
    expect(l.sd).toBeLessThanOrEqual(300);
  });
  it('solving hard ones raises it, missing easy ones lowers it, and it gets surer', () => {
    const up = levelOf(Array.from({ length: 10 }, () => answer({ rating: 1300 })), NOW);
    const down = levelOf(Array.from({ length: 10 }, () => answer({ rating: 900, ok: false })), NOW);
    expect(up.rating).toBeGreaterThan(1350);
    expect(down.rating).toBeLessThan(850);
    expect(up.sd).toBeLessThan(200);
    expect(up.n).toBe(10);
  });
  it('an answer counts half after 60 days: two old ones weigh as much as one of today', () => {
    const old = answer({ at: NOW - 60 * DAY, rating: 1400 });
    const two = levelOf([old, { ...old, itemId: 'li:b' }], NOW);
    const one = levelOf([answer({ rating: 1400 })], NOW);
    expect(two.rating).toBe(one.rating);
    expect(two.sd).toBe(one.sd);
    expect(two.n).toBe(2);
  });
  it('the order of the answers does not matter', () => {
    const xs = play(1250, 40, seeded(4));
    expect(levelOf([...xs].reverse(), NOW + DAY)).toEqual(levelOf(xs, NOW + DAY));
  });
});

describe('it finds the real level of made-up players', () => {
  it('within 100 points after 60 answers, from 700 to 1700', () => {
    const near: boolean[] = [];
    for (const real of [700, 900, 1100, 1300, 1500, 1700]) {
      const off = Array.from({ length: 30 }, (_, k) => levelOf(play(real, 60, seeded(1000 * k + real)), NOW + 3 * DAY).rating - real);
      const bias = off.reduce((a, b) => a + b, 0) / off.length;
      expect(Math.abs(bias), `on average, for ${real}`).toBeLessThanOrEqual(40);
      near.push(...off.map((x) => Math.abs(x) <= 100));
    }
    // 9 in 10 of the 180 made-up players
    expect(near.filter(Boolean).length / near.length).toBeGreaterThanOrEqual(0.87);
  });
  it('the "give or take" is honest: the real level is inside it about two times in three', () => {
    let inside = 0;
    let all = 0;
    for (const real of [800, 1000, 1200, 1400]) for (let k = 0; k < 30; k++) {
      const l = levelOf(play(real, 60, seeded(77 * k + real)), NOW + 3 * DAY);
      if (Math.abs(l.rating - real) <= l.sd) inside++;
      all++;
    }
    expect(inside / all).toBeGreaterThan(0.58);
    expect(inside / all).toBeLessThan(0.8);
  });
  it('practice then really gives him about 80% right', () => {
    const rng = seeded(9);
    const xs = play(1300, 400, rng);
    const later = xs.slice(100);
    const right = later.filter((x) => x.ok).length / later.length;
    expect(right).toBeGreaterThan(0.74);
    expect(right).toBeLessThan(0.86);
  });
});

describe('a bad day', () => {
  it('moves the level by less than one step of difficulty, and it climbs back', () => {
    const drops: number[] = [];
    const left: number[] = [];
    for (let k = 0; k < 20; k++) {
      const rng = seeded(500 + k);
      const usual = play(1300, 100, rng);
      const before = levelOf(usual, NOW + 5 * DAY).rating;
      // tired: 4 in 10 right instead of 8 in 10
      const bad = play(1300, 20, rng, { from: usual, now: NOW + 5 * DAY, chance: () => 0.4 });
      const after = levelOf(bad, NOW + 6 * DAY).rating;
      const again = play(1300, 60, rng, { from: bad, now: NOW + 6 * DAY });
      drops.push(before - after);
      left.push(before - levelOf(again, NOW + 9 * DAY).rating);
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    // measured: 72 points down on average, 116 at worst, 56 still missing after three normal days (then it fades with age)
    expect(mean(drops)).toBeGreaterThan(20);
    expect(mean(drops)).toBeLessThan(90);
    expect(Math.max(...drops)).toBeLessThan(150);
    expect(mean(left)).toBeLessThan(mean(drops) - 10);
  });
});

describe('his level per kind of puzzle', () => {
  const some = (theme: RushTheme, n: number, ok: (i: number) => boolean, rating = 1000) =>
    Array.from({ length: n }, (_, i) => answer({ itemId: `li:${theme}${i}`, themes: [theme], ok: ok(i), rating }));
  it('starts from his overall level, 150 either way', () => {
    const overall = { rating: 1240, sd: 60, n: 50 };
    const none = themeLevelOf([], 'pin', overall, NOW);
    expect(none).toMatchObject({ rating: 1240, n: 0 });
    expect(none.sd).toBeGreaterThan(145);
    expect(none.sd).toBeLessThanOrEqual(150);
    // five misses pull it down, but not to where five misses alone would
    const few = themeLevelOf(some('pin', 5, () => false), 'pin', overall, NOW);
    expect(few.rating).toBeLessThan(1100);
    expect(few.rating).toBeGreaterThan(850);
  });
  it('lists the kinds with 8 answers or more, the weakest first', () => {
    const xs = [...some('fork', 10, () => true), ...some('pin', 9, (i) => i % 3 === 0), ...some('mate1', LEVEL.themeMin - 1, () => true)];
    const list = themeLevels(xs, levelOf(xs, NOW), NOW);
    expect(list.map((t) => t.theme)).toEqual(['pin', 'fork']);
    expect(list[0].rating).toBeLessThan(list[1].rating);
  });
  it('leaves out "other": it names nothing to work on', () => {
    const xs = some('other', 12, () => true);
    expect(themeLevels(xs, levelOf(xs, NOW), NOW)).toEqual([]);
  });
});

describe('which answers it stands on', () => {
  const saved = (p: Partial<TrainerAnswer>): TrainerAnswer => ({
    id: Math.random().toString(36), at: NOW, mode: 'today', kind: 'puzzle', itemId: 'li:a', ok: true, ms: 9000, rating: 1000, themes: ['fork'], ...p,
  });
  const item = (id: string, p: Partial<RushItem> = {}): RushItem => ({
    puzzleId: id, source: 'lichess', themes: ['pin'], rating: 900, ok: true, ms: 4000, fen: '', solution: [], ...p,
  });
  const run = (items: RushItem[], p: Partial<RushRun> = {}): RushRun => ({ id: 'rush-1', at: NOW - 3 * DAY, mode: 'clock5', focus: [], score: 1, strikes: 0, ms: 1000, items, ...p });

  it('puzzles with a rating only: not his own positions, the safe rounds or the looks', () => {
    const out = ratedAnswers([
      saved({ itemId: 'li:a' }),
      saved({ itemId: 'own:g:12', rating: undefined }),
      saved({ itemId: 'safe:g:14', kind: 'safe', rating: undefined }),
      saved({ itemId: 'look:g:15', kind: 'look', rating: undefined }),
    ], []);
    expect(out.map((a) => a.itemId)).toEqual(['li:a']);
  });
  it('the rush runs from before the trainer count too, without his own positions in them', () => {
    const out = ratedAnswers([], [run([item('li:x', { ok: false }), item('own:g:1', { source: 'own', rating: 1000 })])]);
    expect(out).toEqual([{ itemId: 'li:x', at: NOW - 3 * DAY, ok: false, rating: 900, themes: ['pin'] }]);
  });
  it('a run of the new kind never counts twice: its answers are saved one by one', () => {
    const out = ratedAnswers([saved({ itemId: 'li:x', mode: 'rush' })], [run([item('li:x'), item('li:y')], { start: 850 })]);
    expect(out.map((a) => a.itemId)).toEqual(['li:x']);
  });
  it('only the first time he saw a puzzle counts: the second time he may remember it', () => {
    const out = ratedAnswers([
      saved({ itemId: 'li:a', at: NOW, ok: true }),
      saved({ itemId: 'li:a', at: NOW - DAY, ok: false }),
      saved({ itemId: 'li:x', at: NOW, ok: true }),
    ], [run([item('li:x', { ok: false })])]);
    expect(out.find((a) => a.itemId === 'li:a')).toMatchObject({ ok: false, at: NOW - DAY });
    expect(out.find((a) => a.itemId === 'li:x')).toMatchObject({ ok: false, at: NOW - 3 * DAY });
    expect(out).toHaveLength(2);
  });
});
