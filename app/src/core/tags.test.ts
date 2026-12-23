import { describe, expect, it } from 'vitest';
import { detectTags, pliesToGain } from './tags';

describe('tags', () => {
  it('fork', () => {
    expect(detectTags('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7'])).toContain('fork');
  });
  it('pin', () => {
    expect(detectTags('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', ['f1b5'])).toContain('pin');
  });
  it('skewer', () => {
    expect(detectTags('8/8/8/8/3k3q/8/8/R1K5 w - - 0 1', ['a1a4'])).toContain('skewer');
  });
  it('hanging piece', () => {
    expect(detectTags('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', ['d1d5'])).toContain('hanging_piece');
  });
  it('back-rank mate and mate in 1', () => {
    const t = detectTags('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8']);
    expect(t).toContain('back_rank_mate');
    expect(t).toContain('mate_in_1');
  });
  it('mate in 1 that is not a back-rank mate', () => {
    const t = detectTags('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4', ['f3f7']);
    expect(t).toContain('mate_in_1');
    expect(t).not.toContain('back_rank_mate');
  });
  it('unclear, and plies to gain', () => {
    expect(detectTags('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4'])).toEqual(['unclear']);
    expect(pliesToGain('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8'])).toBe(3);
    expect(pliesToGain('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])).toBe(1);
    expect(pliesToGain('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5'])).toBeUndefined();
  });
});
