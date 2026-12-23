import { describe, expect, it } from 'vitest';
import { bestHintFor, gameFenAt, savedMove } from './best';
import { ANALYSIS, GAME, SET_UP, SET_UP_SAVED, START } from './testGame';

const moves = GAME.moves;
const at = (ply: number) => gameFenAt({ moves }, ply)!;
const withAnalysis = (ply: number) => ({ moves, saved: ANALYSIS.moves, ply });

describe('the best move on a board that steps through a saved game', () => {
  it('after a move: the saved best move for the move just played, from the position before it', () => {
    // 3...Nf6?? was played; the card says the best was g6
    expect(bestHintFor(at(6), withAnalysis(6))).toEqual({
      source: 'saved', uci: 'g7g6', san: 'g6', fenBefore: moves[5].fenBefore, played: 'g8f6',
    });
  });

  it('when the move played was the best, the hint is that same move (the arrow sits on the played move)', () => {
    expect(bestHintFor(at(1), withAnalysis(1))).toEqual({
      source: 'saved', uci: 'e2e4', san: 'e4', fenBefore: START, played: 'e2e4',
    });
  });

  it('at the start of the game: the saved best first move, which is the best move for the side to move now', () => {
    expect(bestHintFor(START, withAnalysis(0))).toEqual({ source: 'saved', uci: 'e2e4', san: 'e4', fenBefore: START });
  });

  it('on the final position: still the move just played (the last one), as the card beside the board writes', () => {
    expect(bestHintFor(at(7), withAnalysis(7))).toEqual({
      source: 'saved', uci: 'h5f7', san: 'Qxf7#', fenBefore: moves[6].fenBefore, played: 'h5f7',
    });
  });

  it('a game with no analysis: the engine is asked about the position before the move, so the arrow means the same', () => {
    expect(bestHintFor(at(6), { moves, ply: 6 })).toEqual({ source: 'engine', fen: moves[5].fenBefore, played: 'g8f6' });
    expect(bestHintFor(START, { moves, ply: 0 })).toEqual({ source: 'engine', fen: START });
  });

  it('a move missing from the analysis, or saved without a best move: the engine looks at the position before it', () => {
    const gap = ANALYSIS.moves.filter((r) => r.ply !== 3);
    expect(bestHintFor(at(3), { moves, saved: gap, ply: 3 })).toEqual({ source: 'engine', fen: moves[2].fenBefore, played: 'f1c4' });
    const noBest = ANALYSIS.moves.map((r) => (r.ply === 1 ? { ...r, bestUci: undefined, bestSan: undefined } : r));
    expect(bestHintFor(START, { moves, saved: noBest, ply: 0 })).toEqual({ source: 'engine', fen: START });
  });

  it('an analysis of another game is not used', () => {
    expect(bestHintFor(at(2), { moves, saved: SET_UP_SAVED, ply: 2 })).toEqual({ source: 'engine', fen: moves[1].fenBefore, played: 'e7e5' });
  });

  it('a game that began from a set-up position finds its saved moves although they are counted from move 30', () => {
    expect(SET_UP_SAVED[0].ply).toBe(59);
    const game = { moves: SET_UP.moves, saved: SET_UP_SAVED, ply: 3 };
    expect(bestHintFor(SET_UP.moves[2].fenAfter, game)).toEqual({
      source: 'saved', uci: 'e1d2', san: 'Kd2', fenBefore: SET_UP.moves[2].fenBefore, played: 'e4e5',
    });
  });
});

describe('the best move on any other board: the engine, for the side to move now', () => {
  it('a free board', () => {
    expect(bestHintFor(START)).toEqual({ source: 'engine', fen: START });
  });

  it('a side line: the board has left the game, so the saved moves do not apply', () => {
    const sideLine = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(bestHintFor(sideLine, withAnalysis(2))).toEqual({ source: 'engine', fen: sideLine });
  });

  it('a move count outside the game', () => {
    expect(bestHintFor(START, withAnalysis(99))).toEqual({ source: 'engine', fen: START });
    expect(bestHintFor(START, withAnalysis(-1))).toEqual({ source: 'engine', fen: START });
  });
});

describe('the saved facts of a move', () => {
  it('are found by the move and its position, not by the move number', () => {
    expect(savedMove({ moves, saved: ANALYSIS.moves, ply: 0 }, 5)?.bestUci).toBe('g7g6');
    expect(savedMove({ moves: SET_UP.moves, saved: SET_UP_SAVED, ply: 0 }, 0)?.bestUci).toBe('e2e4');
    expect(savedMove({ moves, ply: 0 }, 0)).toBeUndefined();
    expect(savedMove({ moves, saved: ANALYSIS.moves, ply: 0 }, 7)).toBeUndefined();
  });

  it('the same position with other move counters is the same position', () => {
    const counters = ANALYSIS.moves.map((r) => ({ ...r, fenBefore: r.fenBefore.replace(/ \d+ \d+$/, ' 0 1') }));
    expect(savedMove({ moves, saved: counters, ply: 0 }, 5)?.bestUci).toBe('g7g6');
  });
});
