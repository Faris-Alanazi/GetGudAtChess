import { describe, expect, it } from 'vitest';
import {
  isCheckOrCapture, legalDests, mateInOneMoves, nullMoveFen, seeGain, uciToSan, winningCaptures,
} from './board';

describe('board', () => {
  it('seeGain on three positions', () => {
    expect(seeGain('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'e4d5')).toBe(3); // free knight
    expect(seeGain('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1', 'd2d6')).toBe(-8); // queen for a pawn
    expect(seeGain('4k3/4p3/3n4/8/8/8/3R4/3RK3 w - - 0 1', 'd2d6')).toBe(-1); // rook for knight and pawn
  });
  it('winningCaptures', () => {
    expect(winningCaptures('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1')).toEqual([{ uci: 'e4d5', gain: 3 }]);
    expect(winningCaptures('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1')).toEqual([]);
  });
  it('uciToSan for promotion, castling and en passant', () => {
    expect(uciToSan('8/P7/8/8/8/7k/8/K7 w - - 0 1', 'a7a8q')).toBe('a8=Q');
    expect(uciToSan('8/P7/8/8/8/7k/8/K7 w - - 0 1', 'a7a8n')).toBe('a8=N');
    expect(uciToSan('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('O-O');
    expect(uciToSan('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8')).toBe('O-O-O');
    expect(uciToSan('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toBe('exd6');
    expect(uciToSan('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5e7')).toBeNull();
  });
  it('legalDests, mates, null move, forcing', () => {
    const d = legalDests('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(d.get('g1')?.sort()).toEqual(['f3', 'h3']);
    expect(d.size).toBe(10);
    expect(mateInOneMoves('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).toEqual(['a1a8']);
    expect(nullMoveFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).toBe('6k1/5ppp/8/8/8/8/8/R5K1 b - - 0 1');
    expect(nullMoveFen('R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1')).toBeNull();
    expect(isCheckOrCapture('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe(true);
    expect(isCheckOrCapture('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a2')).toBe(false);
  });
});
