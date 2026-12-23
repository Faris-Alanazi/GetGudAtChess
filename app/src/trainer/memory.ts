// The memory: an item he missed comes back after 1, 3, 7, 16 and 35 days. Only a miss makes a card, so nothing he
// solved at once is ever asked again. A clean answer moves it one step on, a miss puts it back to the start, and after the
// last step it is learned and its card goes. His own positions are not in here: they keep their own schedule on the
// position itself (core/drills.ts gradeDrill, the same steps), so no position ever has two schedules.
import { SRS_DAYS } from '../contracts/config';
import type { TrainerCard } from './types';

const DAY = 86_400_000;
export const LAST_STEP = SRS_DAYS.length - 1;

/** Midnight here at the start of the day `days` after `now`. */
export function dayStart(now: number, days = 0): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** The local day of a moment: "2026-12-22". */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Due from the morning of its day: he should not have to wait for the hour he missed it at. */
export const isDue = (dueAt: number, now: number): boolean => dayStart(dueAt) <= now;

/** An item's card after an answer (`clean`: right, without a hint, and the reason seen when it was asked). Null: no card, because it was never missed or is learned now. */
export function afterAnswer(card: TrainerCard | undefined, item: Pick<TrainerCard, 'id' | 'kind'>, clean: boolean, now: number): TrainerCard | null {
  if (!clean) {
    return { id: item.id, kind: item.kind, box: 1, dueAt: dayStart(now, SRS_DAYS[1]), attempts: (card?.attempts ?? 0) + 1, correct: card?.correct ?? 0, lastAt: now };
  }
  if (!card) return null;
  const seen = { ...card, attempts: card.attempts + 1, correct: card.correct + 1, lastAt: now };
  // before its day he may simply still know it: it keeps its place
  if (!isDue(card.dueAt, now)) return seen;
  if (card.box >= LAST_STEP) return null;
  return { ...seen, box: card.box + 1, dueAt: dayStart(now, SRS_DAYS[card.box + 1]) };
}

/**
 * What comes back today, the most useful first. More comes back than fits in a day, so two lines take turns: what he
 * missed last (the newest first), and what has waited longest for its step. Neither can starve the other.
 */
export function dueOrder<T extends { id: string; box: number; dueAt: number }>(cards: T[], now: number): T[] {
  const due = cards.filter((c) => isDue(c.dueAt, now));
  const late = (c: T) => (now - c.dueAt) / (DAY * SRS_DAYS[Math.min(LAST_STEP, c.box)]);
  const missed = due.filter((c) => c.box <= 1).sort((a, b) => b.dueAt - a.dueAt || a.id.localeCompare(b.id));
  const waiting = due.filter((c) => c.box > 1).sort((a, b) => late(b) - late(a) || a.id.localeCompare(b.id));
  const out: T[] = [];
  for (let i = 0; i < Math.max(missed.length, waiting.length); i++) out.push(...missed.slice(i, i + 1), ...waiting.slice(i, i + 1));
  return out;
}
