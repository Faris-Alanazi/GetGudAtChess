import { describe, expect, it } from 'vitest';
import { letterOf, moved, pieceCode, placed, readPlacement, removed, writePlacement } from './placement';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const EMPTY = '8/8/8/8/8/8/8/8';

describe('the first field of a FEN, read', () => {
  it('puts every piece of the starting position on its square', () => {
    const m = readPlacement(START);
    expect(m.size).toBe(32);
    expect([m.get('a8'), m.get('d8'), m.get('e8'), m.get('h7'), m.get('a2'), m.get('d1'), m.get('e1'), m.get('h1')])
      .toEqual(['r', 'q', 'k', 'p', 'P', 'Q', 'K', 'R']);
    expect(m.get('e4')).toBeUndefined();
  });

  it('takes a whole FEN too: only its first field counts', () => {
    expect([...readPlacement(`${START} w KQkq - 0 1`)]).toEqual([...readPlacement(START)]);
  });

  it('counts the empty squares between the pieces', () => {
    expect(Object.fromEntries(readPlacement('8/1p3k2/8/3Pp3/8/8/6K1/8'))).toEqual({ b7: 'p', f7: 'k', d5: 'P', e5: 'p', g2: 'K' });
  });

  it('never breaks on a text that is no position: what cannot be read is left out', () => {
    expect(readPlacement('').size).toBe(0);
    expect(readPlacement('not a position').size).toBeLessThan(64);
    // a row that is too long does not run on into the next one, and a ninth row does not exist
    expect([...readPlacement('9P/8/8/8/8/8/8/8/K7').keys()]).toEqual([]);
    expect(readPlacement('ppppppppp/8/8/8/8/8/8/8').size).toBe(8);
  });
});

describe('written back', () => {
  it('gives the same text for every position it has read', () => {
    for (const p of [START, EMPTY, '8/1p3k2/8/3Pp3/8/8/6K1/8', 'r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B3/PPP1BPPP/R2Q1RK1', 'k7/8/8/8/8/8/8/7K', 'pppppppp/PPPPPPPP/pppppppp/PPPPPPPP/pppppppp/PPPPPPPP/pppppppp/PPPPPPPP']) {
      expect(writePlacement(readPlacement(p))).toBe(p);
    }
  });

  it('does not mind the order in which the pieces were put on', () => {
    expect(writePlacement(new Map([['h1', 'K'], ['a8', 'k'], ['d4', 'Q']]))).toBe('k7/8/8/8/3Q4/8/8/7K');
  });
});

describe('one piece moved, placed or taken off (setting up a position, and a pawn that waits for its new piece)', () => {
  it('moves it, and what stood on the other square is gone', () => {
    expect(moved(START, 'e2', 'e4')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
    expect(moved('r3k3/1P6/8/8/8/8/8/4K3', 'b7', 'a8')).toBe('P3k3/8/8/8/8/8/8/4K3');
  });

  it('changes nothing when there is no piece, or nowhere to go', () => {
    expect(moved(START, 'e4', 'e5')).toBe(START);
    expect(moved(START, 'e2', 'e2')).toBe(START);
  });

  it('puts a piece on a square, also on one that is taken', () => {
    expect(placed(EMPTY, 'c3', 'n')).toBe('8/8/8/8/8/2n5/8/8');
    expect(placed(START, 'e8', 'Q')).toBe('rnbqQbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  });

  it('takes a piece off', () => {
    expect(removed(START, 'h1')).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1');
    expect(removed(START, 'e5')).toBe(START);
  });
});

describe('the names of a piece', () => {
  it('a FEN letter as the board writes it on the piece: colour, then its letter', () => {
    expect(['K', 'q', 'N', 'p'].map(pieceCode)).toEqual(['wK', 'bQ', 'wN', 'bP']);
  });

  it('a colour and a role as a FEN letter', () => {
    expect(letterOf({ color: 'white', role: 'knight' })).toBe('N');
    expect(letterOf({ color: 'black', role: 'king' })).toBe('k');
    expect(letterOf({ color: 'black', role: 'pawn' })).toBe('p');
  });
});
