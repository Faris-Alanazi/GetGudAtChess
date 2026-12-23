// The chance test: it must stay silent when nothing changed, also when the games of one day are alike, and speak when something did.
import { describe, expect, it } from 'vitest';
import { chanceOfChange, randomFrom, realChanges, together, type ChanceGame } from './chance';

const DAY = 86_400_000;
const T0 = new Date(2026, 8, 1, 18).getTime();

/** `days` playing days with 4 games each; every game is 1 (good) with the chance `p`, moved up or down by the form of its day. */
function games(rnd: () => number, from: number, days: number, p: number, form = 0): ChanceGame[] {
  return Array.from({ length: days }, (_, d) => {
    const today = p + (rnd() < 0.5 ? form : -form);
    return Array.from({ length: 4 }, (_, i): ChanceGame => ({ at: T0 + (from + d) * DAY + i * 600_000, parts: [[rnd() < today ? 1 : 0, 1]] }));
  }).flat();
}
/** How often a change is found (less than 1 in 20 by luck), over many made-up players. */
function found(before: number, after: number, form: number, seed: number, players = 300): number {
  const rnd = randomFrom(seed);
  let n = 0;
  for (let i = 0; i < players; i++) {
    const [p] = chanceOfChange(games(rnd, 0, 20, before, form), games(rnd, 30, 12, after, form), 1, { shuffles: 199, seed: i });
    if (p < 0.05) n++;
  }
  return n / players;
}

describe('chanceOfChange', () => {
  it('nothing changed: about 1 time in 20 or less', () => {
    expect(found(0.5, 0.5, 0, 1)).toBeLessThanOrEqual(0.08);
  });
  it('nothing changed but the days differ a lot (good days, bad days): still about 1 in 20', () => {
    expect(found(0.5, 0.5, 0.3, 2)).toBeLessThanOrEqual(0.08);
  });
  it('a real change is found', () => {
    expect(found(0.35, 0.7, 0, 3)).toBeGreaterThan(0.8);
  });
  it('one playing day against many proves nothing, however good it was', () => {
    const rnd = randomFrom(4);
    const [p] = chanceOfChange(games(rnd, 0, 20, 0), games(rnd, 30, 1, 1), 1);
    expect(p).toBeGreaterThan(0.02);
  });
  it('a time that says nothing about a number has no change', () => {
    const some = games(randomFrom(5), 0, 5, 0.5);
    expect(chanceOfChange(some, [], 1)).toEqual([1]);
    expect(chanceOfChange(some, some.map((g) => ({ ...g, parts: [undefined] })), 1)).toEqual([1]);
  });
  it('says the same every time', () => {
    const a = games(randomFrom(6), 0, 9, 0.4), b = games(randomFrom(7), 20, 9, 0.6);
    expect(chanceOfChange(a, b, 1)).toEqual(chanceOfChange(a, b, 1));
  });
});

describe('together', () => {
  it('adds the pieces of the games: a long game weighs more than a short one', () => {
    expect(together([{ at: 0, parts: [[2, 40]] }, { at: 0, parts: [[1, 10]] }, { at: 0, parts: [undefined] }], 0)).toBeCloseTo(3 / 50, 10);
    expect(together([], 0)).toBeNull();
  });
});

describe('realChanges: many numbers tested together', () => {
  it('one number needs what the level says; the smallest of ten needs ten times less', () => {
    expect(realChanges([0.08], 0.1)).toEqual([true]);
    expect(realChanges([0.02, ...Array(9).fill(0.5)], 0.1).some(Boolean)).toBe(false);
    expect(realChanges([0.008, ...Array(9).fill(0.5)], 0.1).filter(Boolean)).toHaveLength(1);
  });
  it('several strong ones help each other', () => {
    expect(realChanges([0.01, 0.018, 0.5, 0.9], 0.05)).toEqual([true, true, false, false]);
  });
  it('nothing in, nothing out', () => {
    expect(realChanges([], 0.1)).toEqual([]);
  });
});
