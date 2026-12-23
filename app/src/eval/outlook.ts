// Where a rating is likely to be later: the forecast line and the shaded area of "Where am I going?" on Progress, and the
// numbers in the sentences about it. Two things make it, both from the player's own games:
//   the pace     a line through the games of the last eight weeks, counted only as far as those games prove it
//   the wobble   how much a rating jumps about by itself, while the player stays equally strong
// "Likely" means about 8 times in 10. Checked on a real history (standing at every past moment of two busy months and
// looking 1 to 9 weeks ahead, 87 of 100 later ratings fell inside; from one weekday to the next 77 to 93) and on made-up
// players three months ahead, whose real pace is known (72 to 90: outlook.test.ts).
import type { RatingPoint } from '../contracts/types';
import { FORECAST } from '../contracts/config';

const DAY = 86_400_000;

/** 19 times in 20 a measurement lies within this many standard errors of the truth. */
const SURE = 1.96;
/** 8 times in 10. */
const LIKELY = 1.2816;
/**
 * What a pace is weighed against: over months few players gain or lose more than about this many points a month. Drawing
 * the measured pace straight on missed the later rating by 67 points on average (real history, 1 to 9 weeks ahead);
 * saying "nothing changes" missed it by 32, and the weighed pace by 35, while it still shows the direction.
 */
const USUAL = 30;
/** How a rating moves is taken from this many latest games: after a long break the steps are far bigger for a while. */
const LATEST = 30;
/** The lowest rating chess.com gives. */
const LOWEST = 100;

/**
 * The pace of a rating over the last weeks: a straight line through its games (the newest count double), in points per 30
 * days, and how far off luck alone can put it (one standard error).
 *
 * A rating is a sum of steps, one per game: a lucky run lifts every game after it. So its games are not separate
 * measurements of a line, and the usual error of a fitted line is far too small: it calls the pace of a player who never
 * changes "clear" 3 times in 4. The error here is worked out from the steps: the line is a weighted sum of the ratings,
 * and each step counts in every rating after it. With it at most about 1 in 20 such players get a "clear" pace
 * (forecast.test.ts plays them).
 */
function pace(win: RatingPoint[], now: number): { perMonth: number; error: number } {
  const m = win.length;
  if (m < 3) return { perMonth: 0, error: Infinity };
  const xs = win.map((p) => (p.t - now) / DAY);
  const ws = win.map((_, i) => 0.5 + (0.5 * i) / (m - 1));
  const sw = ws.reduce((s, w) => s + w, 0);
  const mx = ws.reduce((s, w, i) => s + w * xs[i], 0) / sw;
  const sxx = ws.reduce((s, w, i) => s + w * (xs[i] - mx) ** 2, 0);
  if (!(sxx > 0)) return { perMonth: 0, error: Infinity };
  const share = ws.map((w, i) => (w * (xs[i] - mx)) / sxx);   // the slope is the sum of share x rating
  const slope = share.reduce((s, a, i) => s + a * win[i].rating, 0);
  const steps = win.slice(1).map((p, i) => p.rating - win[i].rating);
  const mean = steps.reduce((s, d) => s + d, 0) / steps.length;
  const stepVar = steps.reduce((s, d) => s + (d - mean) ** 2, 0) / (steps.length - 1);
  let after = 0, sum = 0;
  for (let i = m - 1; i >= 1; i--) {
    after += share[i];
    sum += after ** 2;
  }
  return { perMonth: slope * 30, error: Math.sqrt(stepVar * sum) * 30 };
}

export interface Outlook {
  /** Rated games in the last weeks, and whether they are enough for a forecast. */
  games: number;
  enough: boolean;
  /** The rating of the latest game; 0 without one. */
  current: number;
  /** The pace to count on, in points per 30 days. */
  perMonth: number;
  /** 8 times in 10 the real pace is within this of it. */
  give: number;
  /** The measured pace is more than luck: a player who stays equally strong shows one like it less than 1 time in 20. */
  clear: boolean;
  /** How far one game moves the rating, lately, and how many are played a day. */
  step: number;
  perDay: number;
}

export function outlook(points: RatingPoint[], now: number): Outlook {
  const sorted = points.filter((p) => p.t <= now).sort((a, b) => a.t - b.t);
  const win = sorted.filter((p) => p.t >= now - FORECAST.windowDays * DAY);
  const current = sorted.at(-1)?.rating ?? 0;
  const enough = win.length >= FORECAST.minGames;
  const { perMonth, error } = pace(win, now);
  // the more the pace can be luck, the less of it counts; the rest of the doubt stays in the range
  const trust = Number.isFinite(error) ? USUAL ** 2 / (USUAL ** 2 + error ** 2) : 0;
  const steps = win.slice(1).map((p, i) => p.rating - win[i].rating).slice(-LATEST);
  return {
    games: win.length, enough, current,
    perMonth: trust * perMonth,
    give: LIKELY * USUAL * Math.sqrt(1 - trust),
    clear: enough && Math.abs(perMonth) > SURE * error,
    step: steps.length ? Math.sqrt(steps.reduce((s, d) => s + d * d, 0) / steps.length) : 0,
    perDay: win.length / FORECAST.windowDays,
  };
}

/**
 * How far the rating is from today's one after `games` more games when the player stays equally strong (one standard
 * error). A rating pulls itself back: after lucky wins the opponents are stronger. So the wobble grows at first and then
 * stays. Nobody knows whether today's rating is a lucky one either, so both ends of the stretch wobble.
 */
function wobble(step: number, games: number): number {
  if (!(step > 0)) return 0;
  const pull = Math.min(0.5, (2 * step * Math.LN10) / 1600);   // what the rating rules take back of every point, a game
  const settled = step ** 2 / (1 - (1 - pull) ** 2);
  return Math.sqrt(2 * settled * (1 - (1 - pull) ** games));
}

export interface Ahead { mid: number; low: number; high: number }

/** Where the rating goes at this pace, `days` from now, and where it likely is (8 times in 10). */
export function ahead(o: Outlook, days: number): Ahead {
  const mid = o.current + (o.perMonth * days) / 30;
  const half = Math.hypot(LIKELY * wobble(o.step, o.perDay * days), (o.give * days) / 30);
  return { mid: Math.max(LOWEST, mid), low: Math.max(LOWEST, mid - half), high: mid + half };
}
