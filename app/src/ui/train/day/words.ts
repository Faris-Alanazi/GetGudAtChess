// Today's 30 minutes in words: the names of its parts, the gold buttons, the pieces of the bar, and the addresses. A part's
// address says that it belongs to the day (&day=1): its end then leads to the next one (DayNext.tsx).
import { lessonLink } from '../../../coach/lesson/address';
import { DAY_MS, minuteLabels, type DayPart, type DayPlan } from '../../../trainer/day';
import { puzzlesLink } from '../../puzzles/address';

const MIN = 60_000;
/** The minutes of a day of training. */
export const DAY_MINUTES = DAY_MS / MIN;
export const DAY_TITLE = `Today's ${DAY_MINUTES} minutes`;

export const PART_NAME: Record<DayPart | 'own', string> = {
  coach: 'With the coach', mix: 'Mixed questions', openings: 'Openings', win: 'Win it', rush: 'Puzzle rush', own: 'Your own choice',
};

export const minutesWords = (n: number): string => (n === 1 ? '1 minute' : `${n} minutes`);
/** Beside the name of a part, while it runs: what it still has. */
export const leftWords = (minutes: number): string => (minutes > 0 ? `${minutes} min left` : 'Time is up');
/** At least one: "0 minutes" is nothing to do. */
const whole = (ms: number): number => Math.max(1, Math.round(ms / MIN));

/** The gold button of the Train page; null: the day is over. */
export function goWords(plan: DayPlan, trained: number): string | null {
  if (!plan.next) return null;
  return trained < MIN / 2 && plan.next.part === plan.parts[0]?.part ? 'Start' : `Go on: ${PART_NAME[plan.next.part]}`;
}

/** The gold button at the end of a part (`from`), or where he stopped in one; null: the day is over. */
export function nextWords(plan: DayPlan, from?: DayPart): string | null {
  if (!plan.next) return null;
  const { part, left, fill } = plan.next;
  const minutes = minutesWords(whole(left));
  return fill ? `${minutes} left: ${PART_NAME[part]}` : `${part === from ? 'Go on' : 'Next'}: ${PART_NAME[part]}, ${minutes}`;
}

/** What each part is, in one line. */
const WHAT: Record<DayPart, string> = {
  coach: 'The coach goes through your last lost game with you.',
  mix: 'Your mistakes, puzzles, safe or not and board vision, in turn.',
  openings: 'The lines whose day has come, then a new one.',
  win: 'One of your won positions, played to the end.',
  rush: 'As many puzzles as you can in three minutes.',
};
/** The line beside the gold button of the Train page. */
export function thenWords(plan: DayPlan): string {
  if (!plan.next) return 'Done for today.';
  if (plan.next.fill) return whole(plan.next.left) === 1 ? '1 minute is left.' : `${whole(plan.next.left)} minutes are left.`;
  return plan.full ? `Your ${DAY_MINUTES} minutes are full. This one is for fun.` : WHAT[plan.next.part];
}

/** The letter over a day ("2026-12-22": T). */
export const weekday = (day: string): string => 'SMTWTFS'[new Date(`${day}T12:00:00`).getDay()];

/** "12 of 30 minutes"; more than 30 is only the number. */
export function countWords(trained: number): string {
  const n = Math.round(trained / MIN);
  return n > DAY_MINUTES ? minutesWords(n) : `${n} of ${DAY_MINUTES} minutes`;
}

export interface BarPart {
  key: string;
  name: string;
  /** Whole minutes; those of all pieces add up to the bar. */
  minutes: number;
  /** Its length (ms), and how much of it is trained (0 to 1). */
  ms: number;
  share: number;
  state: 'done' | 'next' | 'later';
  /** What a press on it starts; null: it is done. */
  part: DayPart | null;
}
export function barOf(plan: DayPlan): BarPart[] {
  const labels = minuteLabels(plan.parts.map((p) => p.ms));
  const next = plan.next && plan.parts.findIndex((p) => !p.over && p.part === plan.next!.part);
  return plan.parts.map((p, i) => ({
    key: p.fill ? 'fill' : p.part, name: PART_NAME[p.part], minutes: labels[i], ms: p.ms, share: p.over ? 1 : p.had / p.ms,
    state: p.over ? 'done' : i === next ? 'next' : 'later',
    part: p.over || p.part === 'own' ? null : p.part,
  }));
}

/** Where a part begins. `gameId`: the game of the lesson. */
export function partLink(part: DayPart, gameId = ''): string {
  const to = { coach: () => lessonLink(gameId), mix: () => puzzlesLink({ mode: 'today' }), openings: () => '/train/openings', win: () => '/train/win', rush: () => puzzlesLink({ mode: 'rush', clock: 'clock3', start: true }) }[part]();
  return `${to}${to.includes('?') ? '&' : '?'}day=1`;
}
/** The address belongs to today's 30 minutes. The mixed questions always do: they are nothing else. */
export function isDayLink(search: string): boolean {
  const q = new URLSearchParams(search);
  return q.get('day') === '1' || q.get('mode') === 'today';
}
