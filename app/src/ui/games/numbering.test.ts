import { describe, expect, it } from 'vitest';
import { numberingOf } from './numbering';
import { BLACK_FIRST, BLACK_FIRST_FEN, NORMAL, WHITE_FIRST, WHITE_FIRST_FEN } from './setupGames';

describe("numberingOf: the review page's steps and the game's own move numbers", () => {
  it.each([
    ['White moves first, at move 12', WHITE_FIRST, 23],
    ['Black moves first, at move 30', BLACK_FIRST, 60],
    ['a normal game', NORMAL, 1],
  ] as const)('%s: agrees with the game reader on every move', (_name, game, first) => {
    const num = numberingOf(game.startFen);
    expect(num.firstPly).toBe(first);
    expect(game.moves.length).toBeGreaterThan(3);
    game.moves.forEach((m, i) => {
      expect(num.gamePly(i + 1)).toBe(m.ply);
      expect(num.stepOf(m.ply)).toBe(i + 1);
    });
  });

  it('the start of the game is step 0, just before the first move', () => {
    for (const fen of [WHITE_FIRST_FEN, BLACK_FIRST_FEN]) {
      const num = numberingOf(fen);
      expect(num.gamePly(0)).toBe(num.firstPly - 1);
      expect(num.stepOf(num.firstPly - 1)).toBe(0);
    }
  });

  it('a number from before the first move is the start (an old link, a mistake on the very first move)', () => {
    const num = numberingOf(BLACK_FIRST_FEN);
    for (const p of [-3, 0, 1, 58, 59]) expect(num.stepOf(p)).toBe(0);
  });

  it('takes the move number from the position: Black to move at move 30 makes the first move "30…"', () => {
    const num = numberingOf(BLACK_FIRST_FEN);
    expect(BLACK_FIRST.moves[0]).toMatchObject({ moveNumber: 30, color: 'black', san: 'Nf6' });
    expect(Math.ceil(num.firstPly / 2)).toBe(30);
    expect(num.firstPly % 2).toBe(0); // an even ply is Black's
    // White to move at move 12: the numbering starts at that same number
    const w = numberingOf(WHITE_FIRST_FEN);
    expect(WHITE_FIRST.moves[0]).toMatchObject({ moveNumber: 12, color: 'white', san: 'c3' });
    expect(Math.ceil(w.firstPly / 2)).toBe(12);
    expect(w.firstPly % 2).toBe(1);
  });

  it('reads a missing or broken move-number field as move 1, the way the game reader does', () => {
    expect(numberingOf('4k3/8/8/8/8/8/4P3/4K3 b - -').firstPly).toBe(2);
    expect(numberingOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 0').firstPly).toBe(1);
    expect(numberingOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 x').firstPly).toBe(1);
  });

  it('a normal game: steps and plies are the same numbers, so nothing changes there', () => {
    const num = numberingOf(NORMAL.startFen);
    for (let p = 0; p <= 12; p++) {
      expect(num.gamePly(p)).toBe(p);
      expect(num.stepOf(p)).toBe(p);
    }
  });
});
