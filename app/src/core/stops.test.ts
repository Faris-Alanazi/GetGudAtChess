import { describe, expect, it } from 'vitest';
import type { Move } from 'chess.js';
import { load, playUci } from './board';
import { stops } from './stops';

const YOU = { your: 'your', their: 'their' }, THEY = { your: 'their', their: 'your' };
/** What `best` does against `reply`, their best answer to `played`. `next`: their best answer to the better move. */
function word(fen: string, played: string, best: string, reply: string, { v = YOU, next }: { v?: typeof YOU; next?: string } = {}) {
  const move = (from: string, uci: string): Move => { const m = playUci(load(from)!, uci); if (!m) throw new Error(`not legal: ${uci}`); return m; };
  const top = move(fen, best);
  return stops(top, move(move(fen, played).after, reply), v, next ? move(top.after, next) : undefined);
}

describe('what the better move does against their best answer', () => {
  it('stands on its square, or in its way', () => {
    expect(word('rnbqkbnr/pp2pppp/2p5/3p4/4PP2/3B4/PPPP2PP/RNBQK1NR b KQkq - 1 3', 'g8f6', 'e7e5', 'e4e5')).toBe('it takes the square e5 before their pawn gets there');
    expect(word('rn1qkbnr/ppp3pp/4p3/4N2Q/4p3/8/PPPP1PPP/RNB1K2R b KQkq - 1 6', 'e8e7', 'g7g6', 'h5f7')).toBe('it blocks the way of their queen to f7');
  });
  it('takes the piece before it moves', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(word(fen, 'g1f3', 'e4d5', 'd5e4')).toBe('it takes their pawn on d5 before it takes your pawn on e4');
    expect(word(fen, 'g1f3', 'e4d5', 'd5e4', { v: THEY })).toBe('it takes your pawn on d5 before it takes their pawn on e4');
    expect(word('r1bq1rk1/pp3ppp/2p2n2/3p2N1/3P4/2NB4/PPP2PPb/R2Q1RK1 w - - 0 11', 'g1h1', 'g1h2', 'h2c7')).toBe('it takes their bishop on h2 before it goes to c7');
  });
  it('gives check, or stops them from castling', () => {
    expect(word('r1bqkb1r/pppp1ppp/2n2n2/8/4P3/4QN2/PPP2PPP/RNB1KB1R b KQkq - 2 5', 'b7b6', 'f8b4', 'e4e5')).toBe('it gives check, so pawn to e5 has to wait');
    expect(word('4k2r/8/8/8/8/8/8/2B1K3 w k - 0 1', 'e1d1', 'c1a3', 'e8g8')).toBe('it stops them from castling short for now');
  });
  it('moves the piece away, unless it is only taken somewhere else', () => {
    const fen = '3r1rk1/1bp1qpp1/2n1pn1p/pBbp4/8/PPN1PN1P/1BQ2PP1/3R1RK1 b - - 4 15';
    expect(word(fen, 'f6e4', 'c6a7', 'b5c6', { next: 'b5d3' })).toBe('it moves your knight away before their bishop can take it');
    expect(word(fen, 'f6e4', 'c6b4', 'b5c6', { next: 'a3b4' })).toBeNull();
  });
  it('their answer can be played, and then something of theirs falls', () => {
    const open = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(word(open, 'h7h6', 'a7a6', 'f1b5')).toBe('after it, bishop to b5 lets you take the bishop there');
    expect(word(open, 'h7h6', 'a7a6', 'f1b5', { v: THEY })).toBe('after it, bishop to b5 lets them take the bishop there');
    expect(word('r1bqk2r/pppp1ppp/2n5/4P3/1b1PP1n1/2N2N2/PPP3PP/R1BQKB1R w KQkq - 1 7', 'f3g5', 'h2h3', 'd7d5')).toBe('after it, pawn to d5 lets you take their knight on g4');
  });
  it('says nothing when it is no different there', () => {
    // they play the same answer to the better move
    expect(word('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', 'h7h6', 'a7a6', 'f1b5', { next: 'f1b5' })).toBeNull();
    // the answer costs nothing after either move
    expect(word('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', 'h7h6', 'a7a6', 'g1f3')).toBeNull();
    // the answer takes the piece that he moved: after the better move there is nothing to take on that square
    expect(word('8/k6p/8/p7/P2Pp1PP/2QqP3/1K6/8 b - - 14 46', 'd3c3', 'd3e2', 'b2c3')).toBeNull();
  });
});
