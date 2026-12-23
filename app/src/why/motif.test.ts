import { describe, expect, it } from 'vitest';
import { motifOf } from './motif';

// Found in a review: two shapes were named
// that the board does not prove, so the card said a false sentence.
describe('castling that gives check', () => {
  // O-O-O+: the rook that lands on d1 gives the check itself; nothing is discovered
  const fen = '3k4/8/8/8/n7/8/2Q5/R3K3 w Q - 0 1';
  it('is not called a discovered check or a double check', () => {
    const mo = motifOf(fen, 'e1c1', ['d8e7', 'c2a4']);
    expect(mo?.kind).not.toBe('discoveredCheck');
    expect(mo?.kind).not.toBe('doubleCheck');
  });
  it('black castling too: O-O+ with the rook checking from f8 is no discovered check', () => {
    const black = '4k2r/8/8/8/8/8/2n5/R4K2 b k - 0 1';
    const mo = motifOf(black, 'e8g8', ['f1e2', 'c2a1']);
    expect(mo?.kind).not.toBe('discoveredCheck');
    expect(mo?.kind).not.toBe('doubleCheck');
  });
});

describe('a check is not a trap', () => {
  it('Bc4+ with the knight already on the rook: "traps their rook" is false', () => {
    // the rook could run before the move; after it, the check gives no time, which is no trap
    const fen = '6k1/6pp/8/r7/8/1N1B4/5PPP/6K1 w - - 0 1';
    expect(motifOf(fen, 'd3c4', ['g8h8', 'b3a5'])).toBeNull();
  });
  it('the castling position of Q1 is no trap either', () => {
    expect(motifOf('3k4/8/8/8/n7/8/2Q5/R3K3 w Q - 0 1', 'e1c1', ['d8e7', 'c2a4'])).toBeNull();
  });
  it('a real trap without check is still named: b3 shuts the bishop in on a2, then the king takes it', () => {
    const fen = '7k/8/8/8/8/8/bPK5/8 w - - 0 1';
    expect(motifOf(fen, 'b2b3', ['h8g8', 'c2b2', 'g8f8', 'b2a2'])).toEqual({ kind: 'trapped', target: { square: 'a2', type: 'b' } });
  });
});
