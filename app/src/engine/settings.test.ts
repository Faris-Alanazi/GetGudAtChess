import { describe, expect, it } from 'vitest';
import { DEFAULT_ENGINE_SETTINGS, DEFAULT_GRADING_LINES, BOARD_TIMES, readEngineSettings } from './settings';

describe('engine settings', () => {
  it('defaults: Lite, Standard, the grading lines of the lines test, 3 board lines, until stopped', () => {
    expect(DEFAULT_ENGINE_SETTINGS).toEqual({ engine: 'lite', strength: 'standard', gradingLines: DEFAULT_GRADING_LINES, boardLines: 3, boardSeconds: 0 });
    expect(BOARD_TIMES).toEqual([1, 3, 10, 30, 0]);
  });
  it('fills what is missing and drops what is wrong', () => {
    expect(readEngineSettings(undefined)).toEqual(DEFAULT_ENGINE_SETTINGS);
    expect(readEngineSettings({ engine: 'full', strength: 'deep', gradingLines: 5, boardLines: 5, boardSeconds: 10 }))
      .toEqual({ engine: 'full', strength: 'deep', gradingLines: 5, boardLines: 5, boardSeconds: 10 });
    expect(readEngineSettings({ gradingLines: 3 }).gradingLines).toBe(3);
    expect(readEngineSettings({ engine: 'huge', strength: 'x', gradingLines: 4, boardLines: 9, boardSeconds: 7 })).toEqual(DEFAULT_ENGINE_SETTINGS);
    expect(readEngineSettings({ boardLines: 0 }).boardLines).toBe(3);
    expect(readEngineSettings({ boardLines: 1 }).boardLines).toBe(1);
  });
});
