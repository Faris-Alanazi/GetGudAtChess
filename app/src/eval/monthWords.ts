// The numbers and sentences of the Months page, in plain words.
import type { MonthUnit } from './compare';
import type { MonthSummary } from './monthly';

/** A number for a box; the row and its group say what it is. */
export function cellText(v: number | null, unit: MonthUnit): string {
  if (v === null || !isFinite(v)) return '–';
  switch (unit) {
    // points: a winning chance out of 100, everywhere else on the page a percentage too
    case 'percent': case 'points': return `${Math.round(v)}%`;
    case 'perGame': return v === 0 ? '0' : v < 1 ? v.toFixed(2) : v.toFixed(1);
    case 'per100moves': return v.toFixed(1);
    case 'seconds': return `${Math.round(v)} s`;
    default: return String(Math.round(v));
  }
}

/** "One thing", "Two things", "12 things". */
export const things = (n: number): string => `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][n] ?? n} thing${n === 1 ? '' : 's'}`;

/** "Am I getting better?" for one mode, answered by what really changed: "Not clearly. One thing got worse in December." */
export function summaryWords(s: Pick<MonthSummary, 'main' | 'spots'>, month: string): string {
  const all = [...s.main, ...s.spots];
  const better = all.filter((x) => x.verdict === 'better').length, worse = all.filter((x) => x.verdict === 'worse').length;
  if (better && worse) return `In part. ${things(better)} got better in ${month}, ${things(worse).toLowerCase()} got worse.`;
  if (better) return `Yes. ${things(better)} got better in ${month}.`;
  return worse ? `Not clearly. ${things(worse)} got worse in ${month}.` : `Not clearly. Nothing really changed in ${month}.`;
}

/** Why one direction is not judged when he played with another clock; null when the clock was the same. */
export function clockWords(s: Pick<MonthSummary, 'clock'>, month: string): string | null {
  const { change, before, after } = s.clock;
  if (change === 'same') return null;
  const games = before === after ? '' : ` In ${month} you mostly played ${after}, before that ${before}.`;
  return change === 'less'
    ? `You had less time to think.${games} That alone makes numbers worse, so nothing is called worse here.`
    : `You had more time to think.${games} That alone makes numbers better, so nothing is called better here.`;
}
