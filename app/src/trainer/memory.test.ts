import { describe, expect, it } from 'vitest';
import { afterAnswer, dayKey, dayStart, dueOrder, isDue, LAST_STEP } from './memory';
import type { TrainerCard } from './types';

const at = (text: string) => Date.parse(text);
const NOW = at('2026-12-22T20:00:00');
const item = { id: 'li:abc', kind: 'puzzle' as const };
const card = (p: Partial<TrainerCard> = {}): TrainerCard => ({ id: 'li:abc', kind: 'puzzle', box: 1, dueAt: dayStart(NOW, 1), attempts: 1, correct: 0, lastAt: NOW, ...p });
const daysTo = (c: TrainerCard | null, now: number) => (c ? Math.round((c.dueAt - dayStart(now)) / 86_400_000) : null);

describe('what he missed comes back', () => {
  it('a first clean answer makes no card: nothing to remember', () => {
    expect(afterAnswer(undefined, item, true, NOW)).toBeNull();
  });
  it('a miss comes back tomorrow, from the morning on, whatever the hour it was missed at', () => {
    const c = afterAnswer(undefined, item, false, NOW)!;
    expect(c).toMatchObject({ id: 'li:abc', kind: 'puzzle', box: 1, attempts: 1, correct: 0, lastAt: NOW });
    expect(isDue(c.dueAt, NOW)).toBe(false);
    expect(isDue(c.dueAt, at('2026-12-22T23:59:00'))).toBe(false);
    expect(isDue(c.dueAt, at('2026-12-23T00:01:00'))).toBe(true);
    expect(isDue(c.dueAt, at('2026-12-23T08:00:00'))).toBe(true);
  });
  it('then after 1, 3, 7, 16 and 35 days, and after that it is learned', () => {
    let now = NOW;
    let c = afterAnswer(undefined, item, false, now)!;
    const steps = [daysTo(c, now)!];
    for (;;) {
      now = c.dueAt + 9 * 3_600_000;
      const next = afterAnswer(c, item, true, now);
      if (!next) break;
      steps.push(daysTo(next, now)!);
      c = next;
    }
    expect(steps).toEqual([1, 3, 7, 16, 35]);
    expect(c.box).toBe(LAST_STEP);
    expect(c.correct).toBe(4);
  });
  it('a miss on the way puts it back to the start', () => {
    const c = afterAnswer(card({ box: 4, dueAt: dayStart(NOW), attempts: 5, correct: 4 }), item, false, NOW)!;
    expect(c).toMatchObject({ box: 1, attempts: 6, correct: 4 });
    expect(daysTo(c, NOW)).toBe(1);
  });
  it('a clean answer before its day does not move it on', () => {
    const early = card({ box: 2, dueAt: dayStart(NOW, 2), attempts: 2, correct: 1 });
    expect(afterAnswer(early, item, true, NOW)).toEqual({ ...early, attempts: 3, correct: 2, lastAt: NOW });
  });
  it('a miss before its day does put it back', () => {
    expect(afterAnswer(card({ box: 3, dueAt: dayStart(NOW, 5) }), item, false, NOW)).toMatchObject({ box: 1, dueAt: dayStart(NOW, 1) });
  });
});

describe('days', () => {
  it('go from midnight to midnight here, also when the clocks change', () => {
    expect(dayKey(at('2026-12-22T00:00:00'))).toBe('2026-12-22');
    expect(dayKey(at('2026-12-22T23:59:59'))).toBe('2026-12-22');
    expect(dayStart(NOW, 1)).toBe(at('2026-12-23T00:00:00'));
    expect(dayStart(at('2026-03-28T12:00:00'), 3)).toBe(at('2026-03-31T00:00:00'));
    expect(dayStart(at('2026-12-31T12:00:00'), 1)).toBe(at('2027-01-01T00:00:00'));
  });
  it('one of his own positions (due at an hour) is due from the morning of that day', () => {
    expect(isDue(at('2026-12-22T21:30:00'), at('2026-12-22T07:00:00'))).toBe(true);
    expect(isDue(at('2026-12-23T00:30:00'), at('2026-12-22T23:00:00'))).toBe(false);
  });
});

describe('which of them first', () => {
  const c = (id: string, box: number, daysAgo: number) => card({ id, box, dueAt: dayStart(NOW, -daysAgo) });
  it('in turn: what he missed last, and what has waited longest for its step', () => {
    const list = [
      c('missed yesterday', 1, 0), c('missed last week', 1, 6), c('missed two days ago', 1, 1),
      c('step 3, a week late', 3, 7), c('step 2, a week late', 2, 7), c('step 5, a week late', 5, 7),
      c('not due yet', 2, -1),
    ];
    expect(dueOrder(list, NOW).map((x) => x.id)).toEqual([
      'missed yesterday', 'step 2, a week late', 'missed two days ago', 'step 3, a week late', 'missed last week', 'step 5, a week late',
    ]);
  });
  it('gives nothing when nothing is due', () => {
    expect(dueOrder([c('later', 1, -1)], NOW)).toEqual([]);
  });
});
