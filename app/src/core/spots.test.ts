import { describe, expect, it } from 'vitest';
import type { MoveRecord } from '../contracts/types';
import { spotOfMove } from './spots';

type In = Parameters<typeof spotOfMove>[0];
/** A costly move as the analysis saves it: the position, the move, the engine's answer to it and its best line. */
function move(fenBefore: string, uci: string, refutation: string[], best: string[], extra: Partial<In> = {}): In {
  const lines = best.length ? [{ uci: best[0], san: '', win: 50, pv: best, depth: 1 }] as MoveRecord['lines'] : undefined;
  return { fenBefore, uci, refutation, lines, bestUci: best[0], phase: 'middlegame', winBefore: 50, ...extra };
}

describe('the precise kind of a costly move', () => {
  it('Safe?: the piece the player moved can be taken where it stands', () => {
    expect(spotOfMove(move('4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', 'f3e5', ['d6e5', 'e1e2', 'e8e7'], ['f3d4', 'e8e7']))).toBe('safe.into_take');
  });

  it('Safe?: the piece the player moved was protecting another one', () => {
    expect(spotOfMove(move('4k3/6b1/8/8/3N4/8/8/3QK3 w - - 0 1', 'd1b1', ['g7d4', 'e1e2', 'e8e7'], ['d4f3', 'e8e7']))).toBe('safe.exposed');
  });

  it('Safe?: the piece the player moved was standing in the line of an attacker', () => {
    expect(spotOfMove(move('4k3/1b6/8/8/4P3/8/8/4K2R w - - 0 1', 'e4e5', ['b7h1', 'e1e2', 'e8e7'], ['h1h2', 'e8e7']))).toBe('safe.exposed');
  });

  it('Threat?: the piece was already attacked and the move did not save it', () => {
    expect(spotOfMove(move('4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 1', 'e1d2', ['g4f3', 'd2e3', 'f3h5'], ['f3d4', 'e8e7']))).toBe('threat.ignored');
  });

  it('Safe?: the move allows a fork', () => {
    expect(spotOfMove(move('4k3/8/8/8/1n6/3B4/8/R3K3 w - - 0 1', 'd3h7', ['b4c2', 'e1d2', 'c2a1', 'd2c3'], ['d3e4', 'e8e7']))).toBe('safe.fork');
  });

  it('Safe?: the move allows checkmate', () => {
    expect(spotOfMove(move('4r1k1/8/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d7', ['e8e1'], ['g2g3', 'e8e1', 'g1g2']))).toBe('safe.mate');
  });

  it('Chance?: a checkmate the player did not play', () => {
    expect(spotOfMove(move('4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', 'g8f8', ['g2g3', 'f8e7'], ['e8e1']))).toBe('chance.mate');
  });

  it('Chance?: a free piece the player did not take', () => {
    expect(spotOfMove(move('4k3/8/7n/8/8/8/8/2B1K3 w - - 0 1', 'e1e2', ['h6f5', 'e2d3'], ['c1h6', 'e8e7']))).toBe('chance.free_piece');
  });

  it('Chance?: a winning trade, whether the piece is worth more or the trade comes out ahead', () => {
    expect(spotOfMove(move('4k3/5p2/4r3/8/3N4/8/8/6K1 w - - 0 1', 'g1g2', ['e6e7', 'g2g3'], ['d4e6', 'f7e6']))).toBe('chance.trade');
    expect(spotOfMove(move('3qk3/8/8/3b4/8/2N5/8/3RK3 w - - 0 1', 'e1e2', ['d5c6', 'e2e3'], ['c3d5', 'd8d5', 'd1d5']))).toBe('chance.trade');
  });

  it('Chance?: a fork, a check that wins a piece, an attack that wins a piece', () => {
    expect(spotOfMove(move('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1e2', ['a8a5', 'b5c3'], ['b5c7', 'e8d7', 'c7a8']))).toBe('chance.fork');
    expect(spotOfMove(move('2q1k3/8/8/8/8/8/8/4K2R w - - 0 1', 'e1e2', ['c8c2', 'e2e3'], ['h1h8', 'e8e7', 'h8c8']))).toBe('chance.check');
    expect(spotOfMove(move('4k3/8/8/n7/8/8/1P6/4K3 w - - 0 1', 'e1e2', ['a5c4', 'e2d3'], ['b2b4', 'e8e7', 'b4a5']))).toBe('chance.attack');
  });

  it('Chance?: a win the code can only show as the engine\'s line', () => {
    expect(spotOfMove(move('4k3/p6p/8/8/8/8/6P1/R3K3 w - - 0 1', 'e1e2', ['h7h6', 'e2e3'], ['g2g4', 'h7h6', 'a1a7']))).toBe('chance.later');
  });

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('Better?: nothing is won or lost, so it is named by where in the game it happened', () => {
    const quiet = (extra: Partial<In>) => spotOfMove(move(START, 'a2a3', ['e7e5', 'e2e4'], ['e2e4', 'e7e5'], extra));
    expect(quiet({ phase: 'opening' })).toBe('better.opening');
    expect(quiet({ phase: 'endgame', winBefore: 90 })).toBe('better.endgame');
    expect(quiet({ phase: 'middlegame', winBefore: 75 })).toBe('better.winning');
    expect(quiet({ phase: 'middlegame', winBefore: 74 })).toBe('better.calm');
  });

  it('a move with no engine line is still named by where in the game it happened', () => {
    expect(spotOfMove({ fenBefore: START, uci: 'a2a3', phase: 'opening', winBefore: 50 })).toBe('better.opening');
    expect(spotOfMove({ fenBefore: 'nonsense', uci: 'a2a3', refutation: ['e7e5'], phase: 'middlegame', winBefore: 50 })).toBe('better.calm');
  });
});

describe('weak spots: only what really happened gets a name', () => {
  it('taking the same piece with the other piece is its own kind', () => {
    expect(spotOfMove({
      fenBefore: 'rn1qkb1r/pp2pppp/2p2B2/3p3b/3PP3/2N2P2/PPP3PP/R2QKBNR b KQkq - 0 6', uci: 'e7f6', phase: 'opening', winBefore: 50,
      refutation: ['h2h4', 'f6f5', 'e4f5', 'f7f6', 'd1d2', 'f8d6', 'e1f2'],
      lines: [{ pv: ['g7f6', 'h2h4', 'h7h6', 'g1e2', 'h5g6', 'e4d5', 'c6d5'] }] as never,
    })).toBe('chance.wrong_piece');
  });

  it('a level pawn trade is not "moving a piece where it gets taken"', () => {
    expect(spotOfMove({
      fenBefore: 'r1bqkbnr/p3pppp/2p5/2pp4/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5', uci: 'e4d5', phase: 'opening', winBefore: 50,
      refutation: ['c6d5', 'e1g1', 'e7e6', 'c2c4', 'd5d4', 'b2b4', 'c5b4'],
      lines: [{ pv: ['d2d3', 'g8f6', 'e4e5', 'f6d7', 'b2b3', 'e7e6', 'c1b2'] }] as never,
    })).toBe('safe.later');
  });
});
