import { describe, expect, it } from 'vitest';
import { DAY_MS, dayNow, emptyDay, isFull, joined, lastSeven, minuteLabels, planDay, trainDay, withDone, withSkipped, withTime, type DayPart, type TimePart, type TrainDay } from './day';

const MIN = 60_000;
const at = (s: string) => new Date(`2026-12-${s}:00`).getTime();
const ALL: Record<DayPart, boolean> = { coach: true, mix: true, openings: true, win: true, rush: true };

/** A day with these minutes behind him; the parts in `done` are over. */
const day = (minutes: Partial<Record<TimePart, number>> = {}, done: DayPart[] = []): TrainDay => {
  let d = emptyDay('2026-12-23');
  for (const [p, n] of Object.entries(minutes)) d = withTime(d, p as TimePart, n * MIN, 1);
  for (const p of done) d = withDone(d, p);
  return d;
};
/** "coach 5, mix 12": every part of the bar with its minutes; a part that is over has a tick. */
const bar = (d: TrainDay, ready: Partial<typeof ALL> = {}) =>
  planDay(d, { ...ALL, ...ready }).parts.map((p) => `${p.fill ? 'fill' : p.part} ${Math.round((p.ms / MIN) * 10) / 10}${p.over ? ' ok' : ''}`).join(', ');
const next = (d: TrainDay, ready: Partial<typeof ALL> = {}) => {
  const n = planDay(d, { ...ALL, ...ready }).next;
  return n && `${n.fill ? 'fill' : n.part} ${Math.round((n.left / MIN) * 10) / 10}`;
};

describe('which day a training belongs to', () => {
  it('the day turns at six in the morning: a training late at night is not cut in two', () => {
    expect(trainDay(at('22T23:59'))).toBe('2026-12-22');
    expect(trainDay(at('23T00:30'))).toBe('2026-12-22');
    expect(trainDay(at('23T05:59'))).toBe('2026-12-22');
    expect(trainDay(at('23T06:00'))).toBe('2026-12-23');
    expect(trainDay(new Date(2027, 0, 1, 3).getTime())).toBe('2026-12-31');
  });
  /** He trained on the 22nd, the last time at this moment. */
  const until = (last: string) => ({ '2026-12-22': withTime(emptyDay('2026-12-22'), 'mix', 22 * MIN, at(last)) });
  it('a training that goes on over six stays in the day it began', () => {
    expect(dayNow({}, at('23T06:10'))).toBe('2026-12-23');
    expect(dayNow(until('23T05:58'), at('23T06:10'))).toBe('2026-12-22');
    expect(dayNow(until('23T07:20'), at('23T07:21'))).toBe('2026-12-22');
  });
  it('half an hour without training, and the new day has begun', () => {
    expect(dayNow(until('23T05:58'), at('23T06:28'))).toBe('2026-12-23');
    expect(dayNow(until('23T05:20'), at('23T06:01'))).toBe('2026-12-23');
    expect(dayNow(until('22T21:00'), at('23T14:00'))).toBe('2026-12-23');
  });
  it('before six it is the day of the clock, however long he rested', () => {
    expect(dayNow(until('22T21:00'), at('23T05:30'))).toBe('2026-12-22');
    expect(dayNow({ '2026-12-21': withTime(emptyDay('2026-12-21'), 'mix', MIN, at('22T05:59')) }, at('22T06:05'))).toBe('2026-12-21');
  });
});

describe('what the 30 minutes are made of', () => {
  it('the five parts in their order, 30 minutes together', () => {
    expect(bar(day())).toBe('coach 5, mix 12, openings 5, win 5, rush 3');
    expect(next(day())).toBe('coach 5');
    expect(planDay(day(), ALL).full).toBe(false);
  });
  it('a part with nothing for him today is not there: its minutes go to the mix', () => {
    expect(bar(day(), { coach: false })).toBe('mix 17, openings 5, win 5, rush 3');
    expect(bar(day(), { coach: false, openings: false, win: false })).toBe('mix 27, rush 3');
    expect(next(day(), { coach: false })).toBe('mix 17');
  });
  it('a long lesson takes its minutes from the mix, a short one gives it some', () => {
    expect(bar(day({ coach: 8 }, ['coach']))).toBe('coach 8 ok, mix 9, openings 5, win 5, rush 3');
    expect(bar(day({ coach: 3 }, ['coach']))).toBe('coach 3 ok, mix 14, openings 5, win 5, rush 3');
  });
  it('the mix keeps at least five minutes: after a very long lesson the last parts fall away', () => {
    expect(bar(day({ coach: 21 }, ['coach']))).toBe('coach 21 ok, mix 5, openings 5');
    expect(bar(day({ coach: 27 }, ['coach']))).toBe('coach 27 ok, mix 5');
  });
  it('what he picked himself counts too: the mix gets shorter, then the last parts fall away', () => {
    expect(bar(day({ single: 10 }))).toBe('own 10 ok, coach 5, mix 2, openings 5, win 5, rush 3');
    expect(bar(day({ single: 12, notation: 8 }))).toBe('own 20 ok, coach 5, openings 5');
    expect(bar(day({ notation: 20 }))).toBe('own 20 ok, coach 5, mix 5');
  });
  it('30 minutes of his own choice are a day too', () => {
    const d = day({ single: 25, notation: 5 });
    expect(next(d)).toBeNull();
    expect(planDay(d, ALL).full).toBe(true);
    expect(bar(d)).toBe('own 30 ok');
  });
});

describe('what comes next', () => {
  it('one part after the other', () => {
    expect(next(day({ coach: 5 }, ['coach']))).toBe('mix 12');
    expect(next(day({ coach: 5, mix: 12 }, ['coach', 'mix']))).toBe('openings 5');
    expect(next(day({ coach: 5, mix: 12, openings: 5 }, ['coach', 'mix', 'openings']))).toBe('win 5');
    expect(next(day({ coach: 5, mix: 12, openings: 5, win: 5 }, ['coach', 'mix', 'openings', 'win']))).toBe('rush 3');
    const d = day({ coach: 5, mix: 12, openings: 5, win: 5, rush: 3 }, ['coach', 'mix', 'openings', 'win', 'rush']);
    expect(next(d)).toBeNull();
    expect(planDay(d, ALL).full).toBe(true);
  });
  it('the mix left half-way goes on with what is left of it', () => {
    const d = day({ coach: 5, mix: 4 }, ['coach']);
    expect(next(d)).toBe('mix 8');
    expect(planDay(d, ALL).parts[1]).toEqual({ part: 'mix', ms: 12 * MIN, had: 4 * MIN, over: false });
  });
  it('the minutes of the mix are over, but for a few seconds: it is over', () => {
    expect(next(day({ coach: 5, mix: 11.7 }, ['coach']))).toBe('openings 5');
  });
  it('five minutes of openings are the openings of the day, however he came to them', () => {
    expect(next(day({ openings: 4.6, coach: 5, mix: 12 }, ['coach', 'mix']))).toBe('win 5');
    expect(bar(day({ openings: 6 }))).toBe('coach 5, mix 11, openings 6 ok, win 5, rush 3');
    expect(next(day({ openings: 2, coach: 5, mix: 12 }, ['coach', 'mix']))).toBe('openings 3');
  });
  it('a lesson, a won game and a rush are only over when he went through them: begun again, they take their time again', () => {
    expect(next(day({ coach: 6 }))).toBe('coach 5');
    expect(next(day({ coach: 5, mix: 12, openings: 5, win: 5, rush: 1 }, ['coach', 'mix', 'openings', 'win']))).toBe('rush 3');
    expect(bar(day({ rush: 1 }))).toBe('coach 5, mix 11, openings 5, win 5, rush 4');
  });
  it('a part he had begun that has nothing left counts as over', () => {
    expect(bar(day({ coach: 3 }), { coach: false })).toBe('coach 3 ok, mix 14, openings 5, win 5, rush 3');
  });
  it('a part done in no time leaves no crumb in the bar', () => {
    expect(bar(day({ openings: 0.2 }, ['openings']), { openings: false })).toBe('coach 5, mix 16.8, win 5, rush 3');
  });
});

describe('how long a part may go on from here', () => {
  const left = (d: TrainDay, part: DayPart, ready: Partial<typeof ALL> = {}) => Math.round((planDay(d, { ...ALL, ...ready }).left[part] ?? 0) / MIN);
  it('the mix: its own minutes, then what is left of them', () => {
    expect(left(day(), 'mix')).toBe(12);
    expect(left(day(), 'mix', { coach: false })).toBe(17);
    expect(left(day({ coach: 5, mix: 5 }, ['coach']), 'mix')).toBe(7);
  });
  it('the mix once it is over: the minutes that are missing at the end, or none', () => {
    expect(left(day({ coach: 5, mix: 12 }, ['coach']), 'mix')).toBe(0);
    expect(left(day({ coach: 5, mix: 12, openings: 2, win: 3, rush: 2 }, ['coach', 'openings', 'win', 'rush']), 'mix')).toBe(6);
    expect(left(day({ mix: 31 }), 'mix')).toBe(0);
  });
  it('the openings: what is left of their five', () => {
    expect(left(day(), 'openings')).toBe(5);
    expect(left(day({ openings: 2 }), 'openings')).toBe(3);
    expect(left(day({ openings: 5 }), 'openings')).toBe(0);
  });
});

describe('a part he skips today', () => {
  it('is gone from the plan, and the mix gets its minutes', () => {
    const d = withSkipped(day(), 'coach');
    expect(bar(d)).toBe('mix 17, openings 5, win 5, rush 3');
    expect(next(d)).toBe('mix 17');
    expect(withSkipped(d, 'coach')).toBe(d);
  });
  it('what he had trained of it stays', () => {
    expect(bar(withSkipped(day({ coach: 3 }), 'coach'))).toBe('coach 3 ok, mix 14, openings 5, win 5, rush 3');
  });
});

describe('quick days and slow days', () => {
  const four: DayPart[] = ['coach', 'mix', 'openings', 'win'];
  it('he was quick: the minutes that are missing are filled by the mix, at the very end', () => {
    const d = day({ coach: 4, mix: 13, openings: 5, win: 2 }, four);
    expect(bar(d)).toBe('coach 4 ok, mix 13 ok, openings 5 ok, win 2 ok, rush 3, fill 3');
    expect(next(d)).toBe('rush 3');
    const e = withDone(withTime(d, 'rush', 2 * MIN, 1), 'rush');
    expect(next(e)).toBe('fill 4');
    expect(planDay(e, ALL).full).toBe(false);
    const f = withTime(e, 'mix', 4 * MIN, 1);
    expect(next(f)).toBeNull();
    expect(planDay(f, ALL).full).toBe(true);
    expect(bar(f)).toBe('coach 4 ok, mix 17 ok, openings 5 ok, win 2 ok, rush 2 ok');
  });
  it('less than half a minute is not missing', () => {
    expect(next(day({ coach: 5, mix: 12, openings: 5, win: 5, rush: 2.6 }, [...four, 'rush']))).toBeNull();
    expect(next(day({ coach: 5, mix: 12, openings: 5, win: 5, rush: 2.4 }, [...four, 'rush']))).toBe('fill 0.6');
  });
  it('a long game does not cost him the rush at the end; the day is full before it', () => {
    const d = day({ coach: 5, mix: 12, openings: 5, win: 9 }, four);
    expect(next(d)).toBe('rush 3');
    expect(planDay(d, ALL).full).toBe(true);
  });
  it('but nothing new begins after more than half an hour and a bit', () => {
    expect(next(day({ coach: 5, mix: 12, openings: 5, win: 11 }, four))).toBeNull();
  });
  it('without anything to fill them with the day is full with fewer minutes', () => {
    const d = day({ win: 6 }, ['win']);
    expect(planDay(d, { coach: false, mix: false, openings: false, win: true, rush: false })).toMatchObject({ next: null, full: true });
  });
  it('a day on which he did nothing is not full, whatever is ready', () => {
    expect(planDay(day(), { coach: false, mix: false, openings: false, win: false, rush: false })).toEqual({ parts: [], next: null, left: {}, full: false });
  });
});

describe('what is kept of a day', () => {
  it('adds time to its training and to the day', () => {
    const d = withTime(withTime(emptyDay('2026-12-23'), 'mix', 1000, 1), 'mix', 500, 2);
    expect(d).toEqual({ id: '2026-12-23', ms: 1500, parts: { mix: 1500 }, done: [], lastAt: 2 });
  });
  it('remembers when the 30 minutes were full, once', () => {
    const d = withTime(day({ mix: 29 }), 'mix', MIN, 77);
    expect(d.fullAt).toBe(77);
    expect(withTime(d, 'mix', MIN, 99).fullAt).toBe(77);
    expect(isFull(d)).toBe(true);
    expect(isFull(day({ mix: 29 }))).toBe(false);
  });
  it('a part is over once', () => {
    expect(withDone(withDone(day(), 'win'), 'win').done).toEqual(['win']);
  });
  it('two copies of the same day: the longer time of each training, and everything that is done', () => {
    const a = day({ mix: 4, win: 2 }, ['win']);
    const b = { ...day({ mix: 6, coach: 1 }, ['coach']), lastAt: 9 };
    expect(joined(a, b)).toEqual({ id: '2026-12-23', ms: 9 * MIN, parts: { mix: 6 * MIN, win: 2 * MIN, coach: MIN }, done: ['coach', 'win'], lastAt: 9 });
    expect(joined(emptyDay('2026-12-23'), emptyDay('2026-12-23'))).toEqual(emptyDay('2026-12-23'));
    expect(joined({ ...a, fullAt: 5 }, b).fullAt).toBe(5);
    expect(joined(withSkipped(a, 'rush'), withSkipped(b, 'rush')).skipped).toEqual(['rush']);
  });
});

describe('the last seven days', () => {
  it('today last; a day done under the old rule stays done', () => {
    const days = { '2026-12-22': day({ mix: 10 }), '2026-12-21': day({ mix: 31 }), '2026-12-19': { ...day({ mix: 20 }), fullAt: 3 } };
    const week = lastSeven(days, new Set(['2026-12-17', '2026-12-01']), '2026-12-22');
    expect(week.map((d) => d.day)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
    expect(week.map((d) => d.done)).toEqual([false, true, false, true, false, true, false]);
    expect(lastSeven({}, new Set(), '2027-01-02').map((d) => d.day)).toContain('2026-12-31');
  });
});

describe('whole minutes beside the bar', () => {
  it('they add up to the whole', () => {
    const ms = [5.4, 11.4, 5.4, 4.4, 3.4].map((m) => m * MIN);
    const labels = minuteLabels(ms);
    expect(labels.reduce((a, b) => a + b, 0)).toBe(30);
    labels.forEach((n, i) => expect(Math.abs(n - ms[i] / MIN)).toBeLessThan(1));
    expect(minuteLabels([5, 12, 5, 5, 3].map((m) => m * MIN))).toEqual([5, 12, 5, 5, 3]);
    expect(DAY_MS).toBe(30 * MIN);
  });
});
