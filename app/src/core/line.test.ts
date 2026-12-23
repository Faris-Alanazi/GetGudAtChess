import { describe, expect, it } from 'vitest';
import { playLine, settleLine, swap, winOf } from './line';

// Found in a review: a promotion counted as "makes
// a new queen" even when the new queen was taken in the same line, so the card named a queen that is not there.
describe('a promotion counts only when the new piece is still there', () => {
  it('d8=Q+ Rxd8 Rxd8+ Kh7: the queen is taken at once, White wins a rook for a pawn: material, not a new queen', () => {
    const ev = settleLine('2r4k/3P4/8/8/8/8/6PP/3R2K1 w - - 0 1', ['d7d8q', 'c8d8', 'd1d8', 'h8h7']);
    expect(ev).toMatchObject({ kind: 'material', winner: 'w', net: 4 });
  });
  it('the new queen moves, takes, and is taken on its new square: material too', () => {
    // d8=Q+ Kh7 Qxd4 cxd4: the queen left d8 before it was taken
    const ev = settleLine('7k/3P4/8/2p5/3r4/8/6PP/6K1 w - - 0 1', ['d7d8q', 'h8h7', 'd8d4', 'c5d4']);
    expect(ev).toMatchObject({ kind: 'material', winner: 'w', net: 4 });
  });
  it('a new queen that stays on the board is still a promotion', () => {
    const ev = settleLine('7k/3P4/8/8/8/8/6PP/6K1 w - - 0 1', ['d7d8q', 'h8h7']);
    expect(ev).toMatchObject({ kind: 'promote', winner: 'w', net: 8 });
  });
});

// A sentence names what a side wins and then tells the moves: the moves told must win exactly that.
describe('what a side wins in a line, and the moves that show it', () => {
  const told = (w: ReturnType<typeof winOf>) => w?.moves.map((m) => m.san).join(' ');
  const line = (fen: string, ucis: string[]) => {
    const moves = playLine(fen, ucis, 14);
    expect(moves).toHaveLength(ucis.length);
    return moves;
  };

  it('waits until the takes are over: a rook for a knight, not a rook', () => {
    const w = winOf(line('4k3/8/8/8/3n4/8/2R5/2K5 b - - 0 1', ['d4c2', 'c1c2', 'e8e7']), 'b');
    expect(w).toMatchObject({ net: 2, at: 1, pieces: { r: 1, n: -1 } });
    expect(told(w)).toBe('Nxc2 Kxc2');
  });

  it('a pawn at once and a rook later are two things: the first is what the moves show, the rook is told apart', () => {
    const w = winOf(line('3q2k1/8/8/8/3P4/8/7K/R7 b - - 0 1', ['d8d4', 'h2h3', 'd4a1', 'h3h4']), 'b');
    expect(w).toMatchObject({ net: 1, pieces: { p: 1 }, later: { kind: 'material', net: 5, pieces: { r: 1 } } });
    expect(told(w)).toBe('Qxd4');
  });

  it('a single pawn more a little later is not worth a word', () => {
    const w = winOf(line('3q2k1/8/8/8/3P4/8/P6K/8 b - - 0 1', ['d8d4', 'h2h3', 'd4a1', 'h3g4', 'a1a2', 'g4g5']), 'b');
    expect(w).toMatchObject({ net: 1, at: 0 });
    expect(w?.later).toBeUndefined();
  });

  it('what is given back a little later was not won: it goes on to where the win stays', () => {
    // Qxd4 wins a knight, then the rook takes two pawns: first the one on a7, then the one on b7
    const w = winOf(line('3q2k1/pp6/8/8/3N4/8/7K/R7 b - - 0 1', ['d8d4', 'h2h3', 'g8g7', 'a1a7', 'd4d6', 'a7b7', 'g7g6', 'h3g4']), 'b');
    expect(w).toMatchObject({ net: 2, at: 3, pieces: { n: 1, p: -1 } });
  });

  it('a new queen further on is told apart too', () => {
    const w = winOf(line('3q2k1/8/8/8/3P4/8/p6K/8 b - - 0 1', ['d8d4', 'h2h3', 'a2a1q', 'h3h2']), 'b');
    expect(w).toMatchObject({ kind: 'material', net: 1, later: { kind: 'promote', net: 8, pieces: {} } });
  });

  it('a bishop for a knight is no difference: a bishop and a pawn for a knight is a pawn', () => {
    expect(swap({ b: 1, p: 1, n: -1 })).toEqual({ won: ['p'], given: [] });
    expect(swap({ r: 1, b: -1 })).toEqual({ won: ['r'], given: ['b'] });
    expect(swap({ q: 1, n: 2, b: -1 })).toEqual({ won: ['q', 'n'], given: [] });
  });

  it('begins at the take that matters when it is told which one', () => {
    const fen = '3q2k1/8/8/8/3P4/8/7K/R7 b - - 0 1';
    const w = winOf(line(fen, ['d8d4', 'h2h3', 'd4a1', 'h3h4']), 'b', 2);
    expect(w).toMatchObject({ net: 6, at: 2, pieces: { p: 1, r: 1 } });
    expect(w?.later).toBeUndefined();
  });

  it('nothing when the other side comes out ahead, or the line stops in the middle of the takes', () => {
    expect(winOf(line('4k3/8/8/8/3n4/8/2R5/2K5 b - - 0 1', ['d4c2', 'c1c2', 'e8e7']), 'w')).toBeNull();
    expect(winOf(line('4k3/8/8/8/3n4/8/2P5/2K5 b - - 0 1', ['d4c2']), 'b')).toBeNull();
  });
});
