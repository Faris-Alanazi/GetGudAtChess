import { describe, expect, it } from 'vitest';
import { phaseOf, phasesForFens, phasesForGame } from './phases';
import { parseGame } from './pgn';

describe('phases', () => {
  it('opening until White has played move 15', () => {
    let text = '';
    for (let i = 0; i < 8; i++) {
      const n = i * 2 + 1;
      text += `${n}. Nf3 Nf6 ${n + 1}. Ng1 Ng8 `;
    }
    const moves = parseGame(text).moves;
    const ph = phasesForGame(moves);
    expect(ph[0]).toBe('opening');
    expect(ph[28]).toBe('opening'); // White's 15th move
    expect(ph[29]).toBe('middlegame'); // Black's 15th move
  });
  it('middlegame by piece count or back rank, endgame by piece count', () => {
    expect(phaseOf('4k3/8/8/8/8/8/8/R2QK2R w - - 0 20')).toBe('endgame');
    expect(phaseOf('r1bqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 3')).toBe('opening');
    expect(phaseOf('r2qk3/pppppppp/2nb1n2/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 6')).toBe('middlegame');
    expect(phaseOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'middlegame')).toBe('middlegame');
  });
  // "6 pieces or fewer" alone counted a queen like a knight, so half the
  // saved endgames began with a queen and two rooks still on the board.
  it('an endgame needs few pieces AND little material', () => {
    // 6 pieces, but queen + rook (14) against queen + 2 rooks + bishop (22): still a middle game
    expect(phaseOf('1r1q1rk1/1b3ppp/8/8/8/8/5PPP/3QR1K1 w - - 0 34', 'middlegame')).toBe('middlegame');
    // rook + knight against rook + bishop (8 and 8)
    expect(phaseOf('2r3k1/5ppp/4b3/8/8/4N3/5PPP/2R3K1 w - - 0 34', 'middlegame')).toBe('endgame');
    // queen + knight against queen (12 and 9): a queen ending
    expect(phaseOf('3q2k1/5ppp/8/8/8/2N5/5PPP/3Q2K1 w - - 0 40', 'middlegame')).toBe('endgame');
    // one side down to a lone knight (14 and 3), or to nothing (19 and 0): an endgame too
    expect(phaseOf('4k3/8/8/3n4/8/8/8/R2QK3 w - - 0 40', 'middlegame')).toBe('endgame');
    expect(phaseOf('4k3/8/8/8/8/8/8/R2QK2R w - - 0 20', 'middlegame')).toBe('endgame');
  });
  it('phasesForFens: the same split from the positions alone, and it never goes back', () => {
    const moves = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6').moves;
    expect(phasesForFens(moves.map((m) => m.fenBefore))).toEqual(phasesForGame(moves));
    expect(phasesForFens([
      '4k3/8/8/8/8/8/8/R2QK2R w - - 0 20',
      'r1bqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 21',
    ])).toEqual(['endgame', 'endgame']);
  });
});
