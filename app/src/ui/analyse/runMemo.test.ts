// The small note that lets an analysis run carry on after a page refresh.
import { describe, expect, it } from 'vitest';
import { readRunMemo, writeRunMemo } from './runMemo';

describe('the note of a run', () => {
  it('is "1" for a run of everything that waits', () => {
    expect(writeRunMemo({})).toBe('1');
    expect(readRunMemo('1')).toEqual({});
  });
  it('remembers the chosen games of a run that was asked for only some', () => {
    const note = writeRunMemo({ only: ['a', 'b'] });
    expect(readRunMemo(note)).toEqual({ background: false, only: ['a', 'b'] });
  });
  it('remembers a background run and its games', () => {
    const note = writeRunMemo({ background: true, only: ['a'] });
    expect(readRunMemo(note)).toEqual({ background: true, only: ['a'] });
  });
  it('still reads a note written before chosen runs were remembered', () => {
    expect(readRunMemo('{"bg":true,"ids":["x","y"]}')).toEqual({ background: true, only: ['x', 'y'] });
  });
  it('reads nothing from no note or a broken one', () => {
    expect(readRunMemo(null)).toBeNull();
    expect(readRunMemo('')).toBeNull();
    expect(readRunMemo('{oops')).toBeNull();
    expect(readRunMemo('{"bg":true}')).toBeNull();
    expect(readRunMemo('"1"')).toBeNull();
  });
  it('drops ids that are not text', () => {
    expect(readRunMemo('{"bg":false,"ids":["a",3,null,"b"]}')).toEqual({ background: false, only: ['a', 'b'] });
  });
  it('remembers the engine and strength of the run, so a refresh carries on with the same ones', () => {
    const choice = { engine: 'full' as const, strength: 'deep' as const };
    expect(readRunMemo(writeRunMemo({ choice }))).toEqual({ choice });
    expect(readRunMemo(writeRunMemo({ only: ['a'], choice, recheck: true }))).toEqual({ background: false, only: ['a'], choice, recheck: true });
    expect(readRunMemo('{"ch":{"engine":"huge","strength":"x"}}')).toEqual({});
    // the grading lines too, when they are 5
    const five = { engine: 'full' as const, strength: 'maximum' as const, lines: 5 as const };
    expect(readRunMemo(writeRunMemo({ choice: five }))).toEqual({ choice: five });
    expect(readRunMemo('{"ch":{"engine":"lite","strength":"fast","lines":7}}')).toEqual({ choice: { engine: 'lite', strength: 'fast' } });
  });
});
