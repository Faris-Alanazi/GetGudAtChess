import { describe, expect, it } from 'vitest';
import { rushRating, RUSH_FLOOR, rushStart } from './picker';

describe('a rush', () => {
  it('starts 350 under his level and gets 35 harder with each one solved', () => {
    expect(rushStart(1250)).toBe(900);
    expect(rushRating(900, 0)).toBe(900);
    expect(rushRating(900, 4)).toBe(1040);
  });
  it('never starts under the easiest puzzles, and stops at the hardest', () => {
    expect(rushStart(500)).toBe(RUSH_FLOOR);
    expect(rushRating(1800, 30)).toBe(2000);
  });
});
