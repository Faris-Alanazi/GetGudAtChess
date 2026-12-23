import { describe, expect, it } from 'vitest';
import type { Why, WhyView } from '../../why/why';
import { shownView } from './view';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const views: WhyView[] = [
  { on: 'before', fen: START, arrows: [{ from: 'd2', to: 'd4', tone: 'green', on: 'before' }] as WhyView['arrows'] },
  { on: 'afterPlayed', fen: AFTER_E4, arrows: [] },
];
const why = { best: 'd2d4', lines: [], arrows: [], proofs: [], views } as unknown as Why;

describe('shownView: which board a Why? line puts on the board', () => {
  // with Why? on, a move on the analysis board once led back to the same position: the board
  // jumped to a line's own board (the position before the move) by itself, and could not be moved there
  it('shows nothing of its own until a line is picked, so the board stays on the real position', () => {
    expect(shownView(why, null)).toBeNull();
  });
  it('shows the picked line', () => {
    expect(shownView(why, 0)).toBe(views[0]);
    expect(shownView(why, 1)).toBe(views[1]);
  });
  it('keeps a pick past the end on the last line, and shows nothing without an answer', () => {
    expect(shownView(why, 7)).toBe(views[1]);
    expect(shownView(null, 0)).toBeNull();
    expect(shownView({ ...why, views: [] }, 0)).toBeNull();
  });
});
