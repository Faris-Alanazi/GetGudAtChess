import { describe, expect, it } from 'vitest';
import { engineCount, engineCountChoices, FULL_ENGINE_MB } from './workers';

describe('how many engines run', () => {
  it('Lite automatic: every core but one', () => {
    expect(engineCount({ engine: 'lite', setting: 0, cores: 16 })).toBe(15);
    expect(engineCount({ engine: 'lite', setting: 0, cores: 2 })).toBe(1);
    expect(engineCount({ engine: 'lite', setting: 0, cores: 1 })).toBe(1);
  });
  it('full automatic: capped by memory', () => {
    expect(engineCount({ engine: 'full', setting: 0, cores: 16, deviceMemory: 8 })).toBe(12);
    expect(engineCount({ engine: 'full', setting: 0, cores: 8, deviceMemory: 8 })).toBe(7);
    expect(engineCount({ engine: 'full', setting: 0, cores: 16, deviceMemory: 4 })).toBe(4);
    expect(engineCount({ engine: 'full', setting: 0, cores: 16, deviceMemory: 2 })).toBe(2);
    expect(engineCount({ engine: 'full', setting: 0, cores: 16 })).toBe(4);   // memory unknown: careful
    expect(FULL_ENGINE_MB).toBeGreaterThan(300);
  });
  it('a chosen number is kept inside the same limits', () => {
    expect(engineCount({ engine: 'lite', setting: 4, cores: 16 })).toBe(4);
    expect(engineCount({ engine: 'lite', setting: 40, cores: 16 })).toBe(15);
    expect(engineCount({ engine: 'full', setting: 14, cores: 16, deviceMemory: 8 })).toBe(12);
  });
});

describe('the choices for "Engines at once" (the same on every page)', () => {
  it('goes up to every core but one', () => {
    expect(engineCountChoices(16)).toEqual([1, 2, 4, 6, 8, 12, 15]);
    expect(engineCountChoices(8)).toEqual([1, 2, 4, 6]);
    expect(engineCountChoices(2)).toEqual([1]);
  });
  it('keeps a saved number that is not in the list, so it still shows', () => {
    expect(engineCountChoices(16, 3)).toEqual([1, 2, 3, 4, 6, 8, 12, 15]);
    expect(engineCountChoices(16, 0)).toEqual([1, 2, 4, 6, 8, 12, 15]);
  });
});
