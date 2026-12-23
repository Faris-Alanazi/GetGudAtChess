import { describe, expect, it } from 'vitest';
import { longestRun } from './madeUp';
import { orderKinds, spread } from './order';

const count = (xs: string[], x: string) => xs.filter((y) => y === x).length;

describe('the order', () => {
  it('starts with a puzzle, never has more than two of a kind in a row, and holds everything', () => {
    for (const safe of [4, 5]) for (const look of [0, 1]) {
      const kinds = orderKinds({ puzzle: 10 - safe - look, safe, look });
      expect(kinds).toHaveLength(10);
      expect(kinds[0]).toBe('puzzle');
      expect([count(kinds, 'safe'), count(kinds, 'look')]).toEqual([safe, look]);
      expect(longestRun(kinds)).toBeLessThanOrEqual(2);
    }
  });
  it('starts with a puzzle also when there are few', () => {
    expect(orderKinds({ puzzle: 1, safe: 6, look: 3 })[0]).toBe('puzzle');
    expect(longestRun(orderKinds({ puzzle: 2, safe: 6, look: 3 }))).toBeLessThanOrEqual(2);
  });
  it('spreads anything evenly', () => {
    expect(spread({ a: 3, b: 1 })).toEqual(['a', 'a', 'b', 'a']);
    expect(spread({ a: 0, b: 2 })).toEqual(['b', 'b']);
    expect(spread({})).toEqual([]);
    expect(longestRun(spread({ again: 5, own: 3, fresh: 5 }))).toBe(1);
  });
});
