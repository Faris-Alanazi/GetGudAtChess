import { describe, expect, it } from 'vitest';
import type { SummaryItem, Trend } from './compare';
import type { MonthSummary } from './monthly';
import { cellText, clockWords, summaryWords } from './monthWords';

const item = (verdict: Trend, i: number): SummaryItem => ({ id: `x${i}`, name: 'X', unit: 'percent', higherIsBetter: true, from: 1, to: 2, verdict });
const main = (...verdicts: Trend[]) => ({ main: verdicts.map(item), spots: [] as SummaryItem[] });
const clock = (c: MonthSummary['clock']) => ({ clock: c });

describe('the Months page in words', () => {
  it('answers "Am I getting better?" with what really changed', () => {
    expect(summaryWords(main(null, null, null), 'December')).toBe('Not clearly. Nothing really changed in December.');
    expect(summaryWords(main('worse', null, null), 'December')).toBe('Not clearly. One thing got worse in December.');
    expect(summaryWords(main('better', 'better', null), 'December')).toBe('Yes. Two things got better in December.');
    expect(summaryWords(main('better', 'better', 'worse', null), 'December')).toBe('In part. Two things got better in December, one thing got worse.');
  });
  it('counts the kinds of mistake that changed too', () => {
    expect(summaryWords({ ...main('better', null), spots: [item('better', 7)] }, 'May')).toBe('Yes. Two things got better in May.');
  });
  it('explains a direction that is not judged because of the clock', () => {
    expect(clockWords(clock({ change: 'same', before: '10 min', after: '10 min' }), 'December')).toBeNull();
    expect(clockWords(clock({ change: 'less', before: '3+2', after: '3 min' }), 'December')).toBe(
      'You had less time to think. In December you mostly played 3 min, before that 3+2. That alone makes numbers worse, so nothing is called worse here.',
    );
    // the usual clock is the same, only the mix changed: no names that would say nothing
    expect(clockWords(clock({ change: 'more', before: '3+2', after: '3+2' }), 'May')).toBe(
      'You had more time to think. That alone makes numbers better, so nothing is called better here.',
    );
  });
  it('writes numbers short', () => {
    expect([cellText(71.4, 'percent'), cellText(0.257, 'perGame'), cellText(1.86, 'perGame'), cellText(0, 'perGame'), cellText(4.96, 'per100moves'), cellText(54.4, 'points'), cellText(null, 'percent')])
      .toEqual(['71%', '0.26', '1.9', '0', '5.0', '54%', '–']);
  });
});
