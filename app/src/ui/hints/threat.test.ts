import { describe, expect, it } from 'vitest';
import { THREAT, nullMoveFen, threatFen, threatIsReal } from './threat';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('the null move: the same position with the other side to move', () => {
  it('flips the side to move, both ways', () => {
    expect(nullMoveFen(START)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1');
    expect(nullMoveFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'))
      .toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  });

  it('clears the en passant square (it belongs to the move that was just played)', () => {
    // 1.e4 Nf6 2.e5 d5: White could take on d6 en passant
    expect(nullMoveFen('rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3'))
      .toBe('rnbqkb1r/ppp1pppp/5n2/3pP3/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
    // 1.Nf3 d5 2.Nc3 d4 3.e4: Black could take on e3 en passant
    expect(nullMoveFen('rnbqkbnr/ppp1pppp/8/8/3pP3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq e3 0 3'))
      .toBe('rnbqkbnr/ppp1pppp/8/8/3pP3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 4');
  });

  it('keeps the castling rights', () => {
    expect(nullMoveFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).toBe('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1');
    expect(nullMoveFen('r3k2r/8/8/8/8/8/8/R3K2R b Kq - 0 1')).toBe('r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 2');
  });

  it('keeps sensible move counters: the 50-move count stays, the move number goes up after Black passes', () => {
    expect(nullMoveFen('4k3/8/8/8/8/8/8/R3K3 w - - 7 40')).toBe('4k3/8/8/8/8/8/8/R3K3 b - - 7 40');
    expect(nullMoveFen('4k3/8/8/8/8/8/8/R3K3 b - - 7 40')).toBe('4k3/8/8/8/8/8/8/R3K3 w - - 7 41');
  });

  it('is null when the side to move is in check (there is no passing then), or for something that is not a position', () => {
    expect(nullMoveFen('R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1')).toBeNull();
    expect(nullMoveFen('4k3/8/8/8/8/8/8/4K2r w - - 0 1')).toBeNull();
    expect(nullMoveFen('not a position')).toBeNull();
  });
});

describe('the position to search for a threat', () => {
  it('is the null move of the board', () => {
    expect(threatFen(START)).toBe(nullMoveFen(START));
  });

  it('is none in check, after checkmate, in stalemate (the game is over) or for a broken position', () => {
    expect(threatFen('R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1')).toBeNull(); // checkmate
    expect(threatFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBeNull(); // stalemate: not in check, no move
    expect(threatFen('4k3/8/8/8/8/8/8/4K2r w - - 0 1')).toBeNull(); // check
    expect(threatFen('nonsense')).toBeNull();
  });
});

describe('a threat is drawn only when it is real', () => {
  it('draws the line at 10 points of winning chance', () => {
    expect(THREAT.minGain).toBe(10);
  });

  it('a forced mate for the side that just moved is always real, however small the change in numbers', () => {
    expect(threatIsReal({ realWin: 96, nullWin: 97.5, nullMate: 1 })).toBe(true);
    expect(threatIsReal({ realWin: 50, nullWin: 97.5, nullMate: 4 })).toBe(true);
  });

  it('a mate the other way (the side that just moved would be mated, even with a free move) is not a threat', () => {
    expect(threatIsReal({ realWin: 2.5, nullWin: 2.5, nullMate: -2 })).toBe(false);
    expect(threatIsReal({ realWin: 3, nullWin: 2.5, nullMate: -1 })).toBe(false);
  });

  it('a mate score of 0 is not a mate for the side that just moved: the numbers decide', () => {
    expect(threatIsReal({ realWin: 40, nullWin: 45, nullMate: 0 })).toBe(false);
  });

  it('just below the line: not real; on it or just above: real', () => {
    expect(threatIsReal({ realWin: 50, nullWin: 59.9 })).toBe(false);
    expect(threatIsReal({ realWin: 50, nullWin: 60 })).toBe(true);
    expect(threatIsReal({ realWin: 50, nullWin: 60.1 })).toBe(true);
    // computer rounding (16.4 - 6.4 is 9.999999999999998) does not move a threat off the line
    expect(threatIsReal({ realWin: 6.4, nullWin: 16.4 })).toBe(true);
  });

  it('nothing changes, or the free move even hurts: no threat', () => {
    expect(threatIsReal({ realWin: 55, nullWin: 55 })).toBe(false);
    expect(threatIsReal({ realWin: 70, nullWin: 52 })).toBe(false);
  });

  it('numbers that are not numbers never make a threat', () => {
    expect(threatIsReal({ realWin: Number.NaN, nullWin: 90 })).toBe(false);
    expect(threatIsReal({ realWin: 10, nullWin: Number.NaN })).toBe(false);
  });
});
