import { describe, expect, it } from 'vitest';
import { arrowFits, coachShapesFor } from './shapes';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_NF3 = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1';

describe("the coach's arrows fit the board they are drawn on", () => {
  it('a move that can be played is shown, for either side', () => {
    expect(arrowFits(START, 'g1', 'f3')).toBe(true);
    expect(arrowFits(START, 'e7', 'e5')).toBe(true); // the other side's move ("they can play ...")
  });

  it('a real attack or protection is shown', () => {
    expect(arrowFits(START, 'd1', 'd2')).toBe(true); // the queen protects the pawn in front of it
  });

  it('an arrow from an empty square, or one that is not a move, is not', () => {
    expect(arrowFits(AFTER_NF3, 'g1', 'f3')).toBe(false); // the knight has already moved: nothing stands on g1
    expect(arrowFits(START, 'e4', 'e5')).toBe(false);
    expect(arrowFits(START, 'a1', 'a8')).toBe(false); // the rook's way is blocked
    expect(arrowFits('nonsense', 'e2', 'e4')).toBe(false);
  });

  it('a drawing made for several positions shows on each only what fits it', () => {
    const drawing = {
      fens: [START, AFTER_NF3],
      shapes: [{ orig: 'g1', dest: 'f3', brush: 'green' as const }, { orig: 'f3', brush: 'yellow' as const }, { orig: 'f3', dest: 'e5', brush: 'blue' as const }],
    };
    // before the move: the arrow of the move, and the marked square
    expect(coachShapesFor(drawing, START)).toEqual([drawing.shapes[0], drawing.shapes[1]]);
    // after the knight moved: the old arrow is gone, the knight's next move is shown
    expect(coachShapesFor(drawing, AFTER_NF3)).toEqual([drawing.shapes[1], drawing.shapes[2]]);
    // another position: nothing
    expect(coachShapesFor(drawing, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toEqual([]);
    expect(coachShapesFor(null, START)).toEqual([]);
  });
});
