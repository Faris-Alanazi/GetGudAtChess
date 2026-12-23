import { describe, expect, it } from 'vitest';
import { clockAllows, clockChange, gameClock, usualClock } from './sameClock';

const g = (baseSeconds: number, incrementSeconds = 0) => ({ baseSeconds, incrementSeconds });

describe('the same clock', () => {
  it('counts the extra seconds a move over 40 moves', () => {
    expect(gameClock(g(180, 2))).toBe(260);
    expect(gameClock(g(600))).toBe(600);
  });
  it('knows more, less and the same time to think', () => {
    expect(clockChange([g(180, 2), g(180, 2)], [g(300, 3)])).toBe('more');
    expect(clockChange([g(300, 3)], [g(180)])).toBe('less');
    expect(clockChange([g(600), g(600)], [g(600)])).toBe('same');
    // one odd game among many changes nothing
    expect(clockChange(Array(20).fill(g(600)), [...Array(19).fill(g(600)), g(900, 10)])).toBe('same');
    expect(clockChange([], [g(600)])).toBe('same');
  });
  it('more time proves nothing when things look better, less time nothing when they look worse', () => {
    expect([clockAllows('more', true), clockAllows('more', false)]).toEqual([false, true]);
    expect([clockAllows('less', true), clockAllows('less', false)]).toEqual([true, false]);
    expect([clockAllows('same', true), clockAllows('same', false)]).toEqual([true, true]);
  });
  it('names the clock as chess.com does', () => {
    expect(usualClock([g(180, 2), g(180, 2), g(600)])).toBe('3+2');
    expect(usualClock([g(600)])).toBe('10 min');
    expect(usualClock([])).toBe('');
  });
});
