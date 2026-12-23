import { describe, expect, it } from 'vitest';
import { clockFacts, clockStateOf } from './clock';
import type { ParsedMove } from '../contracts/types';

describe('clock', () => {
  it('clockStateOf', () => {
    expect(clockStateOf(undefined, 180, 2)).toBe('unknown');
    expect(clockStateOf(100, 180, 2)).toBe('normal'); // estimated game time 260
    expect(clockStateOf(26, 180, 2)).toBe('low');
    expect(clockStateOf(7, 180, 2)).toBe('panic');
    expect(clockStateOf(10, 0, 0)).toBe('unknown');
  });
  it('clockFacts: time spent and state before the move', () => {
    const mv = (color: 'white' | 'black', clock?: number) => ({ color, clock }) as ParsedMove;
    const f = clockFacts([mv('white', 182), mv('black', 175), mv('white', 170), mv('black', 20), mv('black', 5)], 180, 2);
    expect(f[0]).toMatchObject({ timeSpent: 0, clockState: 'normal', clockBefore: 180 });
    expect(f[1].timeSpent).toBe(7);
    expect(f[2].timeSpent).toBe(14);
    expect(f[3]).toMatchObject({ timeSpent: 157, clockState: 'normal' });
    expect(f[4]).toMatchObject({ timeSpent: 17, clockState: 'low', clockBefore: 20 });
    const none = clockFacts([mv('white'), mv('black')], 180, 2);
    expect(none.map((x) => x.clockState)).toEqual(['unknown', 'unknown']);
    expect(none[0].timeSpent).toBeUndefined();
  });
});
