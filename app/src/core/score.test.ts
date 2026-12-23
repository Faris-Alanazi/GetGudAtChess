import { describe, expect, it } from 'vitest';
import { formatScore, scoreFromWin, winPercent } from './win';

describe('the engine score in pawns', () => {
  it('is the reverse of the winning chance', () => {
    for (const cp of [-900, -500, -300, -100, -25, 0, 25, 100, 300, 500, 900]) {
      expect(scoreFromWin(winPercent(cp)), `${cp}`).toBeCloseTo(cp / 100, 6);
    }
  });

  it('matches the examples the help text gives', () => {
    expect(Math.round(winPercent(100))).toBe(59);
    expect(Math.round(winPercent(300))).toBe(75);
    expect(Math.round(winPercent(500))).toBe(86);
    expect(scoreFromWin(50)).toBeCloseTo(0, 9);
  });

  it('stops at ten pawns: a decided game or a forced mate', () => {
    expect(scoreFromWin(winPercent(2500))).toBeCloseTo(10, 6);
    expect(scoreFromWin(winPercent(undefined, 3))).toBeCloseTo(10, 6);
    expect(scoreFromWin(winPercent(undefined, -2))).toBeCloseTo(-10, 6);
    expect(scoreFromWin(100)).toBe(10);
    expect(scoreFromWin(0)).toBe(-10);
  });

  it('is written with a sign and one decimal', () => {
    expect(formatScore(2.14)).toBe('+2.1');
    expect(formatScore(-0.44)).toBe('−0.4');
    expect(formatScore(0.02)).toBe('0.0');
    expect(formatScore(-0.03)).toBe('0.0');
    expect(formatScore(10)).toBe('+10 or more');
    expect(formatScore(-10)).toBe('−10 or more');
    expect(formatScore(10, { short: true })).toBe('+10+');
  });
});
