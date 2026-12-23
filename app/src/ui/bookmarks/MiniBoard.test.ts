// The small boards in the bookmarks honour the piece set chosen in Settings, like every other board.
import { describe, expect, it } from 'vitest';
import { miniPieceStyle } from './MiniBoard';

describe('miniPieceStyle', () => {
  it('draws the classic picture, or the same shape in one flat colour for "Symbols"', () => {
    expect(miniPieceStyle('N', false)).toEqual({ backgroundImage: 'var(--pc-white-knight)', backgroundSize: '100% 100%' });
    const black = miniPieceStyle('q', true)!;
    expect(black.mask).toBe('var(--pc-black-queen) center / 100% 100% no-repeat');
    expect(black.backgroundColor).toBe('#15171c');
    expect(black.backgroundImage).toBeUndefined();
    expect(miniPieceStyle('K', true)!.backgroundColor).toBe('#fafafa');
  });

  it('draws nothing on an empty square', () => {
    expect(miniPieceStyle('', false)).toBeNull();
    expect(miniPieceStyle('', true)).toBeNull();
  });
});
