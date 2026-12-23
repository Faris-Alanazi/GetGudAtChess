import { describe, expect, it } from 'vitest';
import { seeded } from '../rush/picker';
import type { RushPuzzle, RushTheme } from '../rush/types';
import { levelShift, pickPuzzle } from './pick';

const FORK = { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', solution: ['d5c7', 'e8d8', 'c7a8'] };
const FREE = { fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', solution: ['d1d5', 'e8e7', 'd5e5'] };
const make = (id: string, rating: number, themes: RushTheme[], what = FREE): RushPuzzle => ({ id: `li:${id}`, source: 'lichess', rating, themes, ...what });
/** 40 puzzles at every 50 points from 400 to 2000. */
const pool: RushPuzzle[] = Array.from({ length: 33 }, (_, k) => 400 + 50 * k)
  .flatMap((r) => Array.from({ length: 40 }, (_, i) => make(`${r}-${i}`, r, i % 4 === 0 ? ['hanging'] : i % 4 === 1 ? ['fork'] : ['pin'], i % 8 === 1 ? FORK : FREE)));

describe('the next puzzle', () => {
  it('is close to the rating asked for, and not always the same', () => {
    const rng = seeded(1);
    const got = Array.from({ length: 50 }, () => pickPuzzle(pool, { target: 960, skip: () => false }, rng)!.puzzle);
    for (const p of got) expect(Math.abs(p.rating - 960)).toBeLessThanOrEqual(75);
    expect(new Set(got.map((p) => p.id)).size).toBeGreaterThan(20);
  });
  it('is never one he has had', () => {
    const had = new Set(pool.filter((p) => p.rating !== 1300).map((p) => p.id));
    const got = pickPuzzle(pool, { target: 960, skip: (id) => had.has(id) }, seeded(2))!.puzzle;
    expect(got.rating).toBe(1300);
    expect(pickPuzzle(pool, { target: 960, skip: () => true }, seeded(2))).toBeNull();
    expect(pickPuzzle([], { target: 960, skip: () => false }, seeded(2))).toBeNull();
  });
  it('really trains the weak spot asked for, not only by its label', () => {
    const rng = seeded(3);
    for (let i = 0; i < 20; i++) {
      const got = pickPuzzle(pool, { target: 1000, skip: () => false, spots: ['chance.fork'] }, rng)!;
      expect(got.spot).toBe('chance.fork');
      expect(got.puzzle.fen).toBe(FORK.fen); // half of the puzzles labelled "fork" here are no fork
    }
  });
  it('tries the next weak spot when the first has nothing near, and says so when none has', () => {
    const got = pickPuzzle(pool, { target: 1000, skip: () => false, spots: ['chance.mate', 'chance.free_piece'] }, seeded(4))!;
    expect(got.spot).toBe('chance.free_piece');
    expect(pickPuzzle(pool, { target: 1000, skip: () => false, spots: ['chance.mate'] }, seeded(4))).toBeNull();
  });
  it('leaves out a puzzle that cannot be played', () => {
    const broken = [make('x', 1000, ['fork'], { fen: '', solution: [] })];
    expect(pickPuzzle(broken, { target: 1000, skip: () => false }, seeded(5))).toBeNull();
  });
});

describe('his level at the kind of puzzle counts too', () => {
  it('a kind he is weak at gets easier puzzles, so that he still solves about 80%', () => {
    const shift = levelShift({ rating: 1200, sd: 50, n: 100 }, [{ theme: 'fork', rating: 1000, sd: 80, n: 20 }, { theme: 'pin', rating: 1300, sd: 80, n: 20 }]);
    expect(shift(make('a', 1000, ['fork']))).toBe(-200);
    expect(shift(make('a', 1000, ['fork', 'pin']))).toBe(-50);
    expect(shift(make('a', 1000, ['quiet']))).toBe(0);
    const forks = pool.filter((p) => p.themes[0] === 'fork');
    const got = pickPuzzle(forks, { target: 960, skip: () => false, shift }, seeded(6))!.puzzle;
    expect(Math.abs(got.rating - 760)).toBeLessThanOrEqual(75);
  });
});
