import { describe, expect, it } from 'vitest';
import { lineScore, linePreview } from './lineText';

describe('analysis board line text', () => {
  it('scores from White\'s side, like chess.com', () => {
    expect(lineScore({ cp: 35 }, 'w')).toBe('+0.4');
    expect(lineScore({ cp: 35 }, 'b')).toBe('−0.4');
    expect(lineScore({ cp: 0 }, 'w')).toBe('0.0');
    expect(lineScore({ cp: 2000 }, 'w')).toBe('+20.0');
    expect(lineScore({ mate: 3 }, 'w')).toBe('M3');
    expect(lineScore({ mate: 3 }, 'b')).toBe('−M3');
    expect(lineScore({ mate: -2 }, 'w')).toBe('−M2');
  });
  it('shows the first moves of a line in figurine-free SAN with move numbers', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(linePreview(fen, ['d7d5', 'e4d5', 'd8d5'], 6)).toBe('1... d5 2. exd5 Qxd5');
    expect(linePreview(fen, ['d7d5', 'zz'], 6)).toBe('1... d5');
  });
});
