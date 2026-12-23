// One mode's road to its goal, worked out once for everyone who speaks about it: "Where am I going?" on Progress, the
// coach's ready answers and his player file. The numbers come from forecast.ts; here they become plain sentences.
import { FORECAST } from '../contracts/config';
import type { Checkpoint, GameRecord, Goals, GoalSpeed, ModeGoal, RatingPoint } from '../contracts/types';
import { addMonths, checkpoints, forecast, nextStop, ratingSeries, type Forecast } from './forecast';
import { isGoal, withStart } from './goal';
import { ahead } from './outlook';

const DAY = 86_400_000;

export interface Road {
  speed: GoalSpeed;
  now: number;
  points: RatingPoint[];       // every rated game in this mode, oldest first
  current: number | null;      // the latest rating; null = no rated game yet
  goal: ModeGoal | null;       // with its starting rating filled in
  cps: Checkpoint[];           // the straight line from the start to the goal
  next: Checkpoint | null;     // the next stop on it that is not reached yet
  fc: Forecast;
}

export function roadFor(games: GameRecord[], goals: Goals, speed: GoalSpeed, now: number): Road {
  const points = ratingSeries(games, speed);
  const current = points.at(-1)?.rating ?? null;
  const saved = goals[speed];
  const goal = isGoal(saved) ? withStart(saved, games, speed) : null;
  const cps = checkpoints(goal ?? undefined);
  return { speed, now, points, current, goal, cps, next: nextStop(cps, current ?? 0, now), fc: forecast(points, goal, now) };
}

/** How far ahead the forecast looks on every page and in every sentence. */
export const AHEAD_MONTHS = 3;

/** Ratings and paces are never sharper than this: a wobble of 30 points makes "+12.4 a month" a joke. */
const toFive = (n: number) => Math.round(n / 5) * 5;
const toTen = (n: number) => Math.round(n / 10) * 10;

/** The rating at time `t` if they go on like now, and between which two ratings it likely is, as sharp as a page may say it. */
export function likelyAt({ fc, now }: Road, t: number): { about: number; low: number; high: number } {
  const a = ahead(fc, Math.max(0, t - now) / DAY);
  return { about: toFive(a.mid), low: toTen(a.low), high: toTen(a.high) };
}
const signed = (n: number) => (n === 0 ? '0' : `${n > 0 ? '+' : '−'}${Math.abs(n)}`);
/** A number of points a month, to the nearest five: "+35 a month". */
export const perMonthWords = (n: number) => `${signed(toFive(n))} a month`;

/** What a goal asks for. A near goal asks for next to nothing, and "0 a month" would say it asks for nothing at all. */
export const needWords = (n: number) => (n > 0 && toFive(n) === 0 ? 'less than +5 a month' : perMonthWords(n));

/** A stretch of time as a person says it: "3 weeks", "9 months", "2 years". */
export function spanWords(ms: number): string {
  const days = ms / DAY;
  const one = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (days < 45) return one(Math.max(1, Math.round(days / 7)), 'week');
  if (days < 540) return one(Math.round(days / 30.4), 'month');
  return one(Math.round(days / 365), 'year');
}

/** Who a sentence speaks to: the player on their own page, or the coach about the player. */
export type Who = 'you' | 'they';

/** "about +10 a month, give or take 30": the pace to count on, and how far off it can be (8 times in 10). */
export const paceWords = ({ perMonth, give }: Forecast) =>
  `${toFive(perMonth) ? `about ${perMonthWords(perMonth)}` : 'no real change'}, give or take ${Math.max(5, toFive(give))}`;

/** Why there is no forecast in this mode yet; null when there is one. */
export function noForecast({ speed, current, fc }: Road): string | null {
  if (current === null) return `No rated ${speed} games yet.`;
  if (fc.enough) return null;
  return `${fc.games} ${speed} game${fc.games === 1 ? '' : 's'} in the last ${FORECAST.windowDays / 7} weeks. A forecast needs about ${FORECAST.minGames}.`;
}

/** The pace the player has and where it leads in three months; or why there is no forecast yet. */
export function paceLine(road: Road, who: Who = 'you'): string {
  const none = noForecast(road);
  if (none) return none;
  const { about, low, high } = likelyAt(road, addMonths(road.now, AHEAD_MONTHS));
  const you = who === 'you';
  return `${you ? 'Your' : 'Their'} pace is ${paceWords(road.fc)}. Going on like that, ${you ? 'you' : 'they'} are at about ${about} in ${AHEAD_MONTHS} months, likely between ${low} and ${high}.`;
}

/** The few words under the goal: when he is there if he only goes on like now, else what the goal asks. '' when there is nothing to say. */
export function goalLine({ goal, fc }: Road, now: number): string {
  if (!goal || fc.verdict === 'there') return '';
  if (goal.date <= now) return 'The date is over. Set a new one.';
  if (fc.verdict === 'fast_enough' && fc.arrival) return `At this pace in about ${spanWords(fc.arrival.at - now)}.`;
  return fc.neededPerMonth > 0 ? `It needs ${needWords(fc.neededPerMonth)}.` : '';
}

/** "At this pace you get there in about 9 months"; null when there is no forecast or the pace does not lead there. */
export function arrivalLine({ goal, fc }: Road, now: number, who: Who = 'you'): string | null {
  if (!goal) return null;
  if (fc.verdict === 'there') return who === 'you' ? 'You are there.' : 'They are there.';
  if (goal.date <= now) return 'The date is over. Set a new one.';
  if (!fc.enough || toFive(fc.perMonth) <= 0) return null;
  if (!fc.arrival) return 'At this pace it takes more than two years.';
  const about = spanWords(fc.arrival.at - now), soon = spanWords(fc.arrival.soonest - now);
  const late = fc.arrival.latest === null ? null : spanWords(fc.arrival.latest - now);
  const span = late === null ? ` (${soon} at best, maybe years)` : soon === about && late === about ? '' : ` (${soon} to ${late})`;
  return `At this pace ${who} get there in about ${about}${span}.`;
}
