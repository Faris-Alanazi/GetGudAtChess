import { describe, expect, it } from 'vitest';
import { linesWords, nodesWords, restWords, strengthWords } from './runSettings';

describe('the settings in plain words', () => {
  it('says the search size short', () => {
    expect(nodesWords(62_500)).toBe('62.5k');
    expect(nodesWords(250_000)).toBe('250k');
    expect(nodesWords(1_000_000)).toBe('1M');
    expect(nodesWords(16_000_000)).toBe('16M');
  });
  it('names each strength with its search size', () => {
    expect(strengthWords('maximum')).toEqual({ look: 'the deepest look', size: '4M positions a move, 16M on key moves' });
    expect(strengthWords('standard')).toEqual({ look: 'the usual look', size: '250k positions a move, 1M on key moves' });
  });
  it('says how many lines the grading compares', () => {
    expect(linesWords({ pass1Lines: 2, pass2Lines: 3 })).toBe('top 2 moves, 3 on key moves');
    expect(linesWords({ pass1Lines: 5, pass2Lines: 5 })).toBe('top 5 moves');
  });
  it('says the rest', () => {
    expect(restWords({ everyMs: 3_600_000, forMs: 300_000 })).toBe('5-min rest every hour');
    expect(restWords(undefined)).toBe('no rest');
  });
});
