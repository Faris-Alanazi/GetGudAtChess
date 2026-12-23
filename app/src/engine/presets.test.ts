import { describe, expect, it } from 'vitest';
import { GRADING_LINES, STRENGTHS, budgetsFor, gradingOf, parseStamp, searchStamp, stampFor, CURRENT_GRADING } from './presets';

describe('strength presets', () => {
  it('Standard is exactly today\'s budgets', () => {
    expect(budgetsFor('standard')).toEqual({ pass1Nodes: 250_000, pass1Lines: 2, pass2Nodes: 1_000_000, pass2Lines: 3 });
  });
  it('Fast is a quarter, Deep 4 times, Maximum 16 times, in both looks; the lines do not change with the strength', () => {
    expect(budgetsFor('fast')).toEqual({ pass1Nodes: 62_500, pass1Lines: 2, pass2Nodes: 250_000, pass2Lines: 3 });
    expect(budgetsFor('deep')).toEqual({ pass1Nodes: 1_000_000, pass1Lines: 2, pass2Nodes: 4_000_000, pass2Lines: 3 });
    expect(budgetsFor('maximum')).toEqual({ pass1Nodes: 4_000_000, pass1Lines: 2, pass2Nodes: 16_000_000, pass2Lines: 3 });
    expect(STRENGTHS).toEqual(['fast', 'standard', 'deep', 'maximum']);
  });
});

describe('grading lines', () => {
  it('3 = the top 2 moves first and 3 in the deep look; 5 = 5 in both; the nodes stay the same', () => {
    expect(budgetsFor('maximum', 3)).toEqual(budgetsFor('maximum'));
    expect(budgetsFor('maximum', 5)).toEqual({ pass1Nodes: 4_000_000, pass1Lines: 5, pass2Nodes: 16_000_000, pass2Lines: 5 });
    expect(GRADING_LINES).toEqual([3, 5]);
  });
  it('5 lines get their own stamp, read back; 3 lines keep the stamps saved before', () => {
    expect(stampFor({ engine: 'full', strength: 'maximum', lines: 5 }, 'v2')).toBe('sf19-full-4m-16m-l5-v2');
    expect(stampFor({ engine: 'full', strength: 'maximum', lines: 3 }, 'v2')).toBe('sf19-full-4m-16m-v2');
    expect(parseStamp('sf19-full-4m-16m-l5-v2')).toEqual({ engine: 'full', strength: 'maximum', lines: 5, grading: 'v2' });
    expect(parseStamp('sf19-full-4m-16m-l4-v2')).toBeNull();
    expect(gradingOf('sf19-lite-250k-1m-l5-v2')).toBe('v2');
  });
  it('the search of a stamp leaves out its grading lines (they do not change the time)', () => {
    expect(searchStamp('sf19-full-4m-16m-l5-v2')).toBe('sf19-full-4m-16m-v2');
    expect(searchStamp('sf19-full-4m-16m-v2')).toBe('sf19-full-4m-16m-v2');
  });
});

describe('stamps', () => {
  it('Lite at Standard keeps today\'s stamp, so today\'s results stay valid', () => {
    expect(stampFor({ engine: 'lite', strength: 'standard' }, 'v2')).toBe('sf19-lite-250k-1m-v2');
  });
  it('names the engine and the budgets', () => {
    expect(stampFor({ engine: 'full', strength: 'standard' }, 'v2')).toBe('sf19-full-250k-1m-v2');
    expect(stampFor({ engine: 'lite', strength: 'fast' }, 'v2')).toBe('sf19-lite-62.5k-250k-v2');
    expect(stampFor({ engine: 'full', strength: 'maximum' }, 'v3')).toBe('sf19-full-4m-16m-v3');
  });
  it('reads a stamp back', () => {
    for (const engine of ['lite', 'full'] as const) {
      for (const strength of STRENGTHS) {
        expect(parseStamp(stampFor({ engine, strength }, 'v2'))).toEqual({ engine, strength, grading: 'v2' });
      }
    }
    expect(parseStamp('sf19-lite-250k-1m-v1')).toEqual({ engine: 'lite', strength: 'standard', grading: 'v1' });
    expect(parseStamp('garbage')).toBeNull();
    expect(parseStamp('')).toBeNull();
  });
  it('gives the grading part of any stamp, and the current one from config', () => {
    expect(gradingOf('sf19-full-1m-4m-v2')).toBe('v2');
    expect(gradingOf('nonsense')).toBeNull();
    expect(CURRENT_GRADING).toMatch(/^v\d+$/);
  });
});
