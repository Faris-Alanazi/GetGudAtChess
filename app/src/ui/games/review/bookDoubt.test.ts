import { describe, expect, it } from 'vitest';
import { bookDoubt, bookEngineChoice, BOOK_DOUBT_FROM } from './bookDoubt';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const bird = { uci: 'f2f4', fenBefore: START, bestUci: 'e2e4', bestSan: 'e4' };

describe("a book move shows the engine's own choice", () => {
  it("names the long look's first move, as the best-move arrow does", () => {
    expect(bookEngineChoice({ ...bird, lines: [{ pv: ['d2d4', 'd7d5'] }] as never })).toBe('d4');
  });
  it('falls back to the quick look', () => {
    expect(bookEngineChoice(bird)).toBe('e4');
  });
  it('says nothing when the engine agrees or is unknown', () => {
    expect(bookEngineChoice({ ...bird, lines: [{ pv: ['f2f4'] }] as never })).toBeNull();
    expect(bookEngineChoice({ ...bird, bestUci: 'f2f4', bestSan: 'f4' })).toBeNull();
    expect(bookEngineChoice({ uci: 'f2f4', fenBefore: START })).toBeNull();
    expect(bookEngineChoice(undefined)).toBeNull();
  });
});

describe('a book move the engine dislikes says so in the review', () => {
  it('names the mark the other pages count, with the points it gives away', () => {
    expect(bookDoubt(12.4, 'mistake')).toMatchObject({ mark: 'a Mistake', points: 12 });
    expect(bookDoubt(7, 'inaccuracy')).toMatchObject({ mark: 'an Inaccuracy', points: 7 });
    expect(bookDoubt(31, 'blunder')).toMatchObject({ mark: 'a Blunder', points: 31 });
  });
  it('starts where the mistakes list starts', () => {
    expect(BOOK_DOUBT_FROM).toBe(5);
    expect(bookDoubt(4.9, 'inaccuracy')).toBeNull();
    expect(bookDoubt(5, 'inaccuracy')).not.toBeNull();
  });
  it('says nothing for a fine move or when the loss is unknown', () => {
    expect(bookDoubt(6, 'good')).toBeNull();
    expect(bookDoubt(20, 'best')).toBeNull();
    expect(bookDoubt(undefined, 'mistake')).toBeNull();
    expect(bookDoubt(12, undefined)).toBeNull();
  });
});
