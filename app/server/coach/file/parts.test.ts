// The frame of the player file: parts, the most important first, and what happens when it gets too long.
import { describe, expect, it } from 'vitest';
import { dayText, fitted, shortened } from './parts';

const part = (title: string, n: number) => ({ title, lines: Array.from({ length: n }, (_, i) => `${title} line ${i} ${'x'.repeat(20)}`) });

describe('the parts of the player file', () => {
  it('stand one after the other under their titles; a part with nothing to say is not there', () => {
    expect(fitted([{ title: 'A', lines: ['one', 'two'] }, { title: 'Empty', lines: [] }, { title: 'B', lines: ['three'] }], 1000)).toBe('## A\none\ntwo\n\n## B\nthree');
  });

  it('too long: whole parts are left out from the end, never half a line, and the last line says which', () => {
    const parts = [part('First', 5), part('Second', 5), part('Third', 5), part('Fourth', 1)];
    const whole = fitted(parts, 100_000);
    const text = fitted(parts, 450);
    expect(text.length).toBeLessThanOrEqual(450);
    expect(text.startsWith(whole.slice(0, whole.indexOf('\n\n## Third')))).toBe(true);
    expect(text).not.toContain('## Third');
    // a short one after a long one goes too: from the end, not the ones that happen to fit
    expect(text).not.toContain('## Fourth');
    expect(text.split('\n').at(-1)).toBe('(Left out here to keep this file short: Third; Fourth.)');
  });

  it('the most important part is never left out', () => {
    expect(fitted([part('First', 5), part('Second', 1)], 50)).toContain('First line 4');
  });
});

describe('small words', () => {
  it('a day is written out, never "yesterday": a talk can go on over days, and its file stays as it was', () => {
    expect(dayText(new Date(2026, 11, 3, 23).getTime())).toBe('3 Dec 2026');
  });
  it('a long text ends after a whole sentence when there is one, else after a whole word', () => {
    expect(shortened('Short.', 40)).toBe('Short.');
    expect(shortened('We looked at the fork. Then we talked about the clock and more.', 40)).toBe('We looked at the fork.');
    expect(shortened('one two three four five six seven eight nine ten', 20)).toBe('one two three four…');
    expect(shortened('  two\n lines  ', 40)).toBe('two lines');
  });
});
