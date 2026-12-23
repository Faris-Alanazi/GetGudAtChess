import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { wantedOf, whyNot } from './cantPlay';

const why = (fen: string, move: string, me: 'white' | 'black' = fen.split(' ')[1] === 'b' ? 'black' : 'white') => whyNot(fen, wantedOf(fen, move)!, me);

describe('why a move cannot be played', () => {
  it('a piece that is pinned to the king', () => {
    const fen = '4k3/4q3/8/4N3/8/8/8/4K3 w - - 0 1';
    expect(why(fen, 'Nf3')).toBe('Your knight on e5 is pinned: it stands between your king and their queen on e7, so it can\'t go there.');
    expect(why(fen, 'Nf3', 'black')).toBe('Their knight on e5 is pinned: it stands between their king and your queen on e7, so it can\'t go there.');
  });

  it('a check that the move does not stop', () => {
    const fen = '4k3/8/8/8/4r3/8/3P4/N3K3 w - - 0 1';
    expect(why(fen, 'Nb3')).toBe('Your king is in check from their rook on e4, and that move doesn\'t stop it.');
  });

  it('the king: a square they look at, a piece they protect, the other king', () => {
    expect(why('4k3/8/8/8/b7/8/8/4K3 w - - 0 1', 'Kd1')).toBe('Your king can\'t go to d1: their bishop on a4 looks at that square.');
    expect(why('4k3/8/8/8/b7/8/8/3rK3 w - - 0 1', 'Kxd1')).toBe('Your king can\'t take on d1: their bishop on a4 protects that rook.');
    expect(why('8/8/8/8/8/4k3/8/4K3 w - - 0 1', 'Ke2')).toBe('Your king can\'t go to e2: their king on e3 looks at that square.');
  });

  it('something in the way, its own piece on the square, too far', () => {
    const start = new Chess().fen();
    expect(why(start, 'Bg5')).toBe('Your bishop on c1 can\'t get to g5: your own pawn on d2 is in the way.');
    expect(why(start, 'Nd2')).toBe('Your own pawn stands on d2.');
    expect(why(start, 'Nf4')).toBe('None of your knights can get to f4 in one move.');
    expect(why('4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', 'Nf4')).toBe('Your knight on b1 can\'t get to f4 in one move.');
    expect(why('4k3/8/8/8/4p3/8/4R3/4K3 w - - 0 1', 'Re6')).toBe('Your rook on e2 can\'t get to e6: their pawn on e4 is in the way.');
  });

  it('pawns: blocked, two steps, diagonally only to take', () => {
    expect(why('4k3/8/8/4p3/4P3/8/8/4K3 w - - 0 1', 'e5')).toBe('Your pawn on e4 can\'t go forward: their pawn on e5 stands in front of it, and a pawn only takes diagonally.');
    expect(why('4k3/8/8/8/8/4P3/8/4K3 w - - 0 1', 'e5')).toBe('Your pawn on e3 can only go one step: the two steps are for its first move.');
    expect(why('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1', 'exd5')).toBe('Your pawn on e4 goes diagonally only when it takes something, and d5 is empty.');
    expect(why('4k3/4p3/4n3/8/8/8/8/4K3 b - - 0 1', 'e5')).toBe('Your pawn on e7 can\'t go forward: your own knight on e6 stands in front of it, and a pawn only takes diagonally.');
  });

  it('castling: moved before, in the way, out of a check, through a square they look at', () => {
    expect(why('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'O-O')).toBe('You can\'t castle short any more: the king or that rook has moved before.');
    expect(why('4k3/8/8/8/8/8/8/4KB1R w K - 0 1', 'O-O')).toBe('You can\'t castle short yet: your bishop on f1 is in the way.');
    expect(why('4k3/8/8/8/4r3/8/8/4K2R w K - 0 1', 'O-O')).toBe('You can\'t castle out of a check, and their rook on e4 gives one.');
    expect(why('4k3/8/8/8/5r2/8/8/4K2R w K - 0 1', 'O-O')).toBe('You can\'t castle short now: their rook on f4 looks at f1, and the king has to cross only squares that are not attacked.');
    // the rook may cross an attacked square, the king may not
    expect(why('4k3/8/8/8/1r6/8/8/R3K3 w Q - 0 1', 'O-O-O')).toBeNull();
  });

  it('a take without a square', () => {
    const fen = '4k3/8/8/3n4/8/8/8/R3K3 w - - 0 1';
    expect(whyNot(fen, { piece: 'r', victim: 'n', takes: true }, 'white')).toBe('Your rook on a1 can\'t take a knight now.');
    expect(whyNot(fen, { piece: 'r', victim: 'q', takes: true }, 'white')).toBe('They have no queen left to take.');
    expect(whyNot(fen, { piece: 'q', to: 'd5' }, 'white')).toBe('You have no queen left on the board.');
  });

  it('only a square: a pinned piece is told, a guess is not', () => {
    expect(whyNot('4k3/4q3/8/4N3/8/8/8/4K3 w - - 0 1', { to: 'f3' }, 'white')).toMatch(/pinned/);
    expect(whyNot(new Chess().fen(), { to: 'g5' }, 'white')).toBeNull();
  });

  it('a move that can be played has no reason, whatever the board', () => {
    // every move of a few games: never a reason for one that is legal, always one for a piece that may not go there
    const c = new Chess();
    let n = 0;
    for (const san of ['e4', 'c5', 'Nf3', 'd6', 'Bb5+', 'Nc6', 'O-O', 'Bd7', 'Re1', 'Nf6', 'c3', 'a6', 'Bf1', 'Bg4', 'd4', 'cxd4', 'cxd4', 'd5', 'e5', 'Ne4']) {
      if (++n % 4) { c.move(san); continue; }
      const me = c.turn() === 'w' ? 'white' as const : 'black' as const;
      const legal = c.moves({ verbose: true });
      for (const m of legal) expect(whyNot(c.fen(), { piece: m.piece, from: m.from, to: m.to }, me), m.san).toBeNull();
      for (const p of c.board().flat()) {
        if (!p || p.color !== c.turn()) continue;
        for (const f of 'abcdefgh') for (const r of '12345678') {
          const to = f + r;
          if (to === p.square || legal.some((m) => m.from === p.square && m.to === to)) continue;
          expect(whyNot(c.fen(), { piece: p.type, from: p.square, to }, me), `${p.type} ${p.square} ${to} after ${san}`).toMatch(/\.$/);
        }
      }
      c.move(san);
    }
  });

  it('reads a move as a tool writes it', () => {
    const fen = new Chess().fen();
    expect(wantedOf(fen, 'Nf4')).toEqual({ piece: 'n', to: 'f4' });
    expect(wantedOf(fen, '12...Nbd7+')).toEqual({ piece: 'n', file: 'b', to: 'd7' });
    expect(wantedOf(fen, 'exd5')).toEqual({ piece: 'p', file: 'e', to: 'd5', takes: true });
    expect(wantedOf(fen, '0-0')).toEqual({ castle: 'k' });
    expect(wantedOf(fen, 'g1f3')).toEqual({ piece: 'n', from: 'g1', to: 'f3' });
    expect(wantedOf(fen, 'hello')).toBeNull();
  });
});
