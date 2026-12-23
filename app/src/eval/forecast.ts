// What the way a rating moves (outlook.ts) says about its goal: what the goal needs, whether that fits, and when it is
// reached at this pace. Also the straight line from the start of a goal to the goal, with its stops.
import type { Checkpoint, GameRecord, GoalSpeed, ModeGoal, RatingPoint } from '../contracts/types';
import { ahead, outlook, type Outlook } from './outlook';

const DAY = 86_400_000;
const MONTH = 30 * DAY;

/** Rated chess.com games of one mode, oldest first. */
export function ratingSeries(games: GameRecord[], speed: GoalSpeed): RatingPoint[] {
  return games
    .filter((g) => g.source === 'chesscom' && g.rated && g.speed === speed && g.playerRating !== undefined)
    .sort((a, b) => a.playedAt - b.playedAt)
    .map((g) => ({ t: g.playedAt, rating: g.playerRating as number }));
}

/** The same day of the month and hour, `months` later (or earlier). */
export function addMonths(t: number, months: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + months, d.getDate(), d.getHours(), d.getMinutes()).getTime();
}

/** In the last weeks before the goal date a three-month stop is left out: the goal itself is the next stop. */
const LAST_STOP_GAP = 45 * DAY;

/**
 * The plan: a straight line from the rating the goal started at to the goal rating on the goal date, with a stop every
 * three months. Empty without a real goal. A start already above the goal gets a flat plan.
 */
export function checkpoints(g: ModeGoal | undefined): Checkpoint[] {
  if (!g || !(g.rating > 0) || !(g.date > g.start)) return [];
  const start = Math.min(g.from, g.rating);
  const stop = (label: string, date: number): Checkpoint => ({
    label, date, rating: Math.round(start + ((date - g.start) / (g.date - g.start)) * (g.rating - start)),
  });
  const out = [stop('Start', g.start)];
  for (let months = 3; ; months += 3) {
    const date = addMonths(g.start, months);
    if (date > g.date - LAST_STOP_GAP) break;
    out.push(stop(`Month ${months}`, date));
  }
  out.push(stop('Goal', g.date));
  return out;
}

/** The plan's rating at time t: straight lines between the stops, flat outside them. */
export function targetAt(t: number, cps: Checkpoint[]): number {
  if (!cps.length) return 0;
  const sorted = [...cps].sort((a, b) => a.date - b.date);
  if (t <= sorted[0].date) return sorted[0].rating;
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i];
    if (t <= b.date) {
      const f = b.date === a.date ? 1 : (t - a.date) / (b.date - a.date);
      return a.rating + f * (b.rating - a.rating);
    }
  }
  return sorted[sorted.length - 1].rating;
}

/** The stop to aim for now: the first one still to come that the rating has not reached yet. Null when there is none. */
export function nextStop(cps: Checkpoint[], current: number, now: number): Checkpoint | null {
  return [...cps].sort((a, b) => a.date - b.date).find((c) => c.date > now && c.rating > current) ?? null;
}

/** An answer further away than this is not given: eight weeks of games say nothing about years. */
const FAR = 2 * 365 * DAY;

export interface Forecast extends Outlook {
  /** What the goal asks from today on, in points per 30 days; 0 without a goal, when it is reached or when its date is over. */
  neededPerMonth: number;
  /** When the goal is reached at this pace. Null when the pace does not lead there or the answer is years away. */
  arrival: { at: number; soonest: number; latest: number | null } | null;   // latest null: it could also take many years
  /**
   * there: the goal is reached. fast_enough: going on like now, the rating is there by the goal's date. too_slow: even
   * the top of the likely range is below it. open: it can go either way. unknown: no goal, its date is over, or too few games.
   */
  verdict: 'there' | 'fast_enough' | 'too_slow' | 'open' | 'unknown';
}

/** The pace, and what it says about the goal. Without a goal only the pace counts. */
export function forecast(points: RatingPoint[], goal: { rating: number; date: number } | null, now: number): Forecast {
  const o = outlook(points, now);
  const gap = goal ? Math.max(0, goal.rating - o.current) : 0;
  const left = goal ? goal.date - now : 0;
  const neededPerMonth = left > 0 ? gap / (left / MONTH) : 0;

  const inTime = (perMonth: number) => (perMonth > 0 ? (gap / perMonth) * MONTH : Infinity);
  let arrival: Forecast['arrival'] = null;
  if (o.enough && gap > 0 && inTime(o.perMonth) <= FAR) {
    const late = inTime(o.perMonth - o.give);
    arrival = { at: now + inTime(o.perMonth), soonest: now + inTime(o.perMonth + o.give), latest: late <= FAR ? now + late : null };
  }

  const end = ahead(o, Math.max(0, left) / DAY);
  const verdict: Forecast['verdict'] = goal && o.current > 0 && gap === 0 ? 'there'
    : !goal || left <= 0 || !o.enough ? 'unknown'
      : end.mid >= goal.rating ? 'fast_enough'
        : end.high < goal.rating ? 'too_slow' : 'open';
  return { ...o, neededPerMonth, arrival, verdict };
}
