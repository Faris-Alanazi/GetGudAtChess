// Today's 30 minutes, as plain rules: the trainings a day is made of, how much of each is done, what comes next, and when
// the day is full. The minutes are measured (ui/train/day/clock.ts) and kept (days.ts); nothing here reads or saves, and
// the server may use it too.
import { dayKey } from './memory';

const MIN = 60_000;
/** A day of training. */
export const DAY_MS = 30 * MIN;

/** The trainings of the day, in their order. mix: his mistakes, puzzles, safe or not and board vision, shuffled. */
const DAY_PARTS = ['coach', 'mix', 'openings', 'win', 'rush'] as const;
export type DayPart = (typeof DAY_PARTS)[number];
/** Where a minute of training counts: a part of the day, the notation, or one kind of question he picked himself. */
export type TimePart = DayPart | 'notation' | 'single';

/** One day of training (collection `train_days`). */
export interface TrainDay {
  /** trainDay() of its minutes: "2026-12-23". */
  id: string;
  /** All the time he trained that day (ms): its parts together. */
  ms: number;
  parts: Partial<Record<TimePart, number>>;
  /** The parts he went through to their end. */
  done: DayPart[];
  /** The parts he did not want that day. */
  skipped?: DayPart[];
  /** When the 30 minutes were full. */
  fullAt?: number;
  /** When he last trained: a training that goes on over the turn of the day stays in this one (dayNow). */
  lastAt?: number;
}

/** How long each one is meant to take. The mix has no length of its own: it gets what the others leave. */
const PLAN = { coach: 5 * MIN, openings: 5 * MIN, win: 5 * MIN, rush: 3 * MIN };
/** The least the mix gets when others took long: what costs him most games is trained there. */
const MIX_LEAST = 5 * MIN;
/** Less than this is nothing: too little for one more question. */
const ENOUGH = MIN / 2;
/** The fun end may go this far over the 30 minutes: a long game before it does not cost him the rush. */
const OVER = 5 * MIN;

// ----- which day -----

/** He often trains late: the day turns at six in the morning, so a training after midnight still belongs to the evening. */
const TURNS_AT = 6;
/** One training: he goes on after a rest shorter than this. */
const REST = 30 * MIN;

/** The training day of a moment (`back`: so many days before it). */
export function trainDay(at: number, back = 0): string {
  const d = new Date(at);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, d.getHours() - TURNS_AT).getTime());
}

/** The day he is in now: a training that goes on over six in the morning is not cut in two, it stays in the day it began. */
export function dayNow(days: Record<string, TrainDay>, now: number): string {
  const before = trainDay(now, 1);
  const last = days[before]?.lastAt;
  return last !== undefined && now - last < REST ? before : trainDay(now);
}

// ----- what is kept of it -----

export const emptyDay = (id: string): TrainDay => ({ id, ms: 0, parts: {}, done: [] });

export const isFull = (d: TrainDay): boolean => d.fullAt !== undefined || d.ms >= DAY_MS - ENOUGH;

export function withTime(d: TrainDay, part: TimePart, ms: number, now: number): TrainDay {
  const next = { ...d, ms: d.ms + ms, parts: { ...d.parts, [part]: (d.parts[part] ?? 0) + ms }, lastAt: now };
  return next.fullAt === undefined && isFull(next) ? { ...next, fullAt: now } : next;
}

export const withDone = (d: TrainDay, part: DayPart): TrainDay => (d.done.includes(part) ? d : { ...d, done: [...d.done, part] });

export const withSkipped = (d: TrainDay, part: DayPart): TrainDay => (d.skipped?.includes(part) ? d : { ...d, skipped: [...(d.skipped ?? []), part] });

/** Two copies of the same day (another window of the app went on with it): the longer time of each training. */
export function joined(a: TrainDay, b: TrainDay): TrainDay {
  const parts: TrainDay['parts'] = { ...a.parts };
  for (const [p, ms] of Object.entries(b.parts) as [TimePart, number][]) parts[p] = Math.max(parts[p] ?? 0, ms);
  const full = [a.fullAt, b.fullAt].filter((t) => t !== undefined);
  const last = [a.lastAt, b.lastAt].filter((t) => t !== undefined);
  const skipped = DAY_PARTS.filter((p) => a.skipped?.includes(p) || b.skipped?.includes(p));
  return {
    id: a.id, ms: Object.values(parts).reduce((s, ms) => s + ms, 0), parts,
    done: DAY_PARTS.filter((p) => a.done.includes(p) || b.done.includes(p)),
    ...(skipped.length ? { skipped } : {}),
    ...(full.length ? { fullAt: Math.min(...full) } : {}),
    ...(last.length ? { lastAt: Math.max(...last) } : {}),
  };
}

// ----- the plan -----

/** One piece of the bar. */
export interface PlanPart {
  /** own: what he picked himself today, outside the five. */
  part: DayPart | 'own';
  /** Its length: what it took once it is over, else what he has had of it and what is still planned. */
  ms: number;
  /** How much of that is trained. */
  had: number;
  over: boolean;
  /** Minutes that are still missing when everything else is over: more of the mix. */
  fill?: boolean;
}
export interface DayPlan {
  parts: PlanPart[];
  /** What comes next, and how long it is meant to take from here; null: the day is over. */
  next: { part: DayPart; left: number; fill: boolean } | null;
  /** How long each part may still go on from here (ms); one that is over is not in it. */
  left: Partial<Record<DayPart, number>>;
  /** The day counts: the 30 minutes are full, or there is nothing left to fill them with. */
  full: boolean;
}

/**
 * The day as it stands. `has`: which trainings have something for him now. A part without anything, or one he skips, is left
 * out and the mix gets its minutes; so it does when another part took less, and it gives what another took more, or what he
 * trained by his own choice. When that is not enough, the last parts fall away.
 */
export function planDay(d: TrainDay, has: Record<DayPart, boolean>): DayPlan {
  const had = (p: TimePart) => d.parts[p] ?? 0;
  const ready = Object.fromEntries(DAY_PARTS.map((p) => [p, has[p] && !d.skipped?.includes(p)])) as Record<DayPart, boolean>;
  const over = new Set(DAY_PARTS.filter((p) => d.done.includes(p)
    || (p === 'openings' && had(p) >= PLAN.openings - ENOUGH)
    // begun, and there is nothing more of it (the game of the lesson was deleted)
    || (!ready[p] && had(p) > ENOUGH)));

  /** What each part that is not over still takes; the minutes nobody has asked for yet. */
  const left = new Map<DayPart, number>();
  let free = DAY_MS - d.ms;
  let dropped = false;
  for (const p of DAY_PARTS) {
    if (over.has(p) || !ready[p]) continue;
    // a lesson, a game and a rush begin again when he left them half-way; the mix and the openings go on
    const needs = p === 'mix' ? Math.max(0, MIX_LEAST - had('mix') - had('single')) : p === 'openings' ? PLAN.openings - had(p) : PLAN[p];
    const fits = free >= needs / 2 || (p === 'rush' && !dropped && free >= needs - OVER);
    if (!fits) { dropped = true; continue; }
    left.set(p, needs);
    free -= needs;
  }
  if (!over.has('mix') && ready.mix) {
    const mix = (left.get('mix') ?? 0) + Math.max(0, free);
    free = 0;
    if (mix > ENOUGH) left.set('mix', mix);
    else {
      left.delete('mix');
      if (had('mix') > ENOUGH) over.add('mix');
    }
  }

  const parts: PlanPart[] = [];
  const own = had('notation') + had('single');
  if (own > ENOUGH) parts.push({ part: 'own', ms: own, had: own, over: true });
  for (const p of DAY_PARTS) {
    const more = left.get(p);
    if (more !== undefined) parts.push({ part: p, ms: had(p) + more, had: had(p), over: false });
    else if (over.has(p) && had(p) > ENOUGH) parts.push({ part: p, ms: had(p), had: had(p), over: true });
  }
  const fill = ready.mix && over.has('mix') && free > ENOUGH;
  if (fill) parts.push({ part: 'mix', ms: free, had: 0, over: false, fill });

  const first = DAY_PARTS.find((p) => left.has(p));
  const next = first ? { part: first, left: left.get(first)!, fill: false } : fill ? { part: 'mix' as const, left: free, fill } : null;
  return { parts, next, left: { ...Object.fromEntries(left), ...(fill ? { mix: free } : {}) }, full: isFull(d) || (!next && d.ms > 0) };
}

// ----- the numbers beside it -----

/** Whole minutes for each piece of the bar, so that they add up to the whole. */
export function minuteLabels(ms: number[]): number[] {
  let sum = 0;
  return ms.map((m) => {
    const before = Math.round(sum / MIN);
    sum += m;
    return Math.round(sum / MIN) - before;
  });
}

/** The last seven days, `today` last. `old`: days that were done before a day was 30 minutes (trainer_sessions). */
export function lastSeven(days: Record<string, TrainDay>, old: ReadonlySet<string>, today: string): { day: string; done: boolean }[] {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => {
    const day = dayKey(new Date(y, m - 1, d + i - 6, 12).getTime());
    return { day, done: old.has(day) || (!!days[day] && isFull(days[day])) };
  });
}
