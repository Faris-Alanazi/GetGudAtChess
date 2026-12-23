import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { materialOf } from './material';

const after = (...sans: string[]) => {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return c.fen();
};

describe('the taken pieces and the material count beside each player', () => {
  it('nothing is taken at the start', () => {
    const m = materialOf(new Chess().fen());
    expect(m.white).toEqual({ taken: [], plus: 0 });
    expect(m.black).toEqual({ taken: [], plus: 0 });
  });

  it('a taken pawn shows beside the side that took it, with +1', () => {
    const m = materialOf(after('e4', 'd5', 'exd5'));
    expect(m.white).toEqual({ taken: ['p'], plus: 1 });
    expect(m.black).toEqual({ taken: [], plus: 0 });
  });

  it('lists the taken pieces highest value first', () => {
    // White is missing a knight and a pawn, Black a rook and a bishop
    const m = materialOf('rn1qkbn1/pppppppp/8/8/8/8/1PPPPPPP/R1BQKBNR w Qq - 0 1');
    expect(m.white.taken).toEqual(['r', 'b']);
    expect(m.black.taken).toEqual(['n', 'p']);
  });

  it('gives the lead to the side ahead only', () => {
    // Black is a rook up
    const m = materialOf('r3k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(m.black.plus).toBe(5);
    expect(m.white.plus).toBe(0);
  });

  it('a promoted extra queen is never counted as taken, nor the pawn it came from', () => {
    // White has two queens and seven pawns: the eighth pawn became the queen
    const m = materialOf('4k3/8/8/8/8/8/PPPPPPP1/QQ2K3 w - - 0 1');
    expect(m.black.taken).not.toContain('q');
    expect(m.black.taken).not.toContain('p');
    expect(m.white.plus).toBeGreaterThan(0);
  });
});
