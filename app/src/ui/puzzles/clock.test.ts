import { describe, expect, it } from 'vitest';
import { clockText, hold, isOut, leftAt, newClock, run, usedAt } from './clock';

const MIN = 60_000;

describe('the clock of a session', () => {
  it('does not run before it is started', () => {
    const c = newClock(5 * MIN);
    expect(leftAt(c, 0)).toBe(5 * MIN);
    expect(leftAt(c, 10 * MIN)).toBe(5 * MIN);
    expect(isOut(c, 10 * MIN)).toBe(false);
  });

  it('counts down while it runs', () => {
    const c = run(newClock(5 * MIN), 1000);
    expect(leftAt(c, 1000)).toBe(5 * MIN);
    expect(leftAt(c, 31_000)).toBe(5 * MIN - 30_000);
  });

  it('stands still while an answer is on the board, however long he reads', () => {
    let c = run(newClock(5 * MIN), 0);
    c = hold(c, 30_000);
    expect(leftAt(c, 30_000)).toBe(270_000);
    expect(leftAt(c, 30_000 + 60 * MIN)).toBe(270_000);
    c = run(c, 30_000 + 60 * MIN);
    expect(leftAt(c, 30_000 + 60 * MIN)).toBe(270_000);
    expect(leftAt(c, 40_000 + 60 * MIN)).toBe(260_000);
  });

  it('starting twice or stopping twice changes nothing', () => {
    let c = run(newClock(MIN), 0);
    c = run(c, 20_000);
    expect(leftAt(c, 20_000)).toBe(40_000);
    c = hold(c, 20_000);
    c = hold(c, 50_000);
    expect(leftAt(c, 50_000)).toBe(40_000);
  });

  it('is out at zero and never goes under it', () => {
    const c = run(newClock(MIN), 0);
    expect(isOut(c, MIN - 1)).toBe(false);
    expect(isOut(c, MIN)).toBe(true);
    expect(leftAt(c, 9 * MIN)).toBe(0);
  });

  it('adds up the time he really played, reading left out', () => {
    let c = run(newClock(null), 0);
    c = hold(c, 10_000);
    c = run(c, 100_000);
    c = hold(c, 105_000);
    expect(usedAt(c, 999_999)).toBe(15_000);
    expect(leftAt(c, 999_999)).toBeNull();
    expect(isOut(c, 999_999)).toBe(false);
  });

  it('a computer clock that jumps back never gives time or takes it', () => {
    const c = run(newClock(MIN), 50_000);
    expect(leftAt(c, 40_000)).toBe(MIN);
    expect(usedAt(hold(c, 40_000), 40_000)).toBe(0);
  });
});

describe('clockText', () => {
  it('minutes and seconds, rounded up, so 0:00 is only shown when the time is over', () => {
    expect(clockText(300_000)).toBe('5:00');
    expect(clockText(299_100)).toBe('5:00');
    expect(clockText(61_000)).toBe('1:01');
    expect(clockText(900)).toBe('0:01');
    expect(clockText(0)).toBe('0:00');
    expect(clockText(-5)).toBe('0:00');
  });
});
