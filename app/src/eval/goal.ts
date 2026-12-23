// The rating goals, one for each mode. Nothing here is built in: a goal starts on the day the player sets it, from the
// rating they have that day.
import type { GameRecord, Goals, GoalSpeed, ModeGoal, Settings } from '../contracts/types';
import { ratingSeries } from './forecast';

/** In the order of every list of goals: the slowest first, as chess.com shows them. */
export const GOAL_SPEEDS: readonly GoalSpeed[] = ['rapid', 'blitz', 'bullet'];

type GoalSettings = Pick<Settings, 'goals' | 'goalRating' | 'goalStart' | 'goalDate' | 'startRatings'>;

/** A goal counts when it has a rating and ends after it starts. */
export const isGoal = (g: ModeGoal | undefined): g is ModeGoal => !!g && g.rating > 0 && g.date > g.start;

/**
 * The player's goals. Settings saved before 22 December 2026 have one goal for blitz and rapid together, in four fields:
 * it becomes a goal for each of the two, with the same rating, dates and starting rating. `goals` (even an empty one)
 * always wins, so this happens once: a goal removed later does not come back from the old fields.
 */
export function goalsOf(s: GoalSettings): Goals {
  if (s.goals) return s.goals;
  const rating = s.goalRating ?? 0, start = s.goalStart ?? 0, date = s.goalDate ?? 0;
  const out: Goals = {};
  for (const speed of ['blitz', 'rapid'] as const) {
    const g: ModeGoal = { rating, start, date, from: s.startRatings?.[speed] ?? 0 };
    if (isGoal(g)) out[speed] = g;
  }
  return out;
}

/** True when at least one mode has a goal. */
export const hasGoal = (s: GoalSettings): boolean => GOAL_SPEEDS.some((k) => isGoal(goalsOf(s)[k]));

/** The player's latest rated chess.com rating in one mode (0 = no rated game yet). */
export const currentRating = (games: GameRecord[], speed: GoalSpeed): number => ratingSeries(games, speed).at(-1)?.rating ?? 0;

/**
 * A first goal to offer in a mode: about 150 points above the rating there, rounded up to a hundred, one year from now.
 * Null without a rated game in that mode.
 */
export function suggestGoal(games: GameRecord[], speed: GoalSpeed, now: number): { rating: number; date: number } | null {
  const base = currentRating(games, speed);
  if (!base) return null;
  const d = new Date(now);
  return {
    rating: Math.ceil((base + 150) / 100) * 100,
    date: new Date(d.getFullYear() + 1, d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()).getTime(),
  };
}

/** What to save when the player sets a goal now: the plan starts today, from today's rating in that mode. */
export function startGoal(games: GameRecord[], speed: GoalSpeed, goal: { rating: number; date: number }, now: number): ModeGoal {
  return { rating: goal.rating, start: now, date: goal.date, from: currentRating(games, speed) };
}

/** The goals with one of them set, changed or (null) removed. */
export function withGoal(goals: Goals, speed: GoalSpeed, goal: ModeGoal | null): Goals {
  const out = { ...goals };
  if (goal) out[speed] = goal;
  else delete out[speed];
  return out;
}

/**
 * The same goal with a missing starting rating filled in: the rating the player had when the goal began (their last rated
 * game before it, or their first one after it). Stays 0 in a mode they have never played rated.
 */
export function withStart(g: ModeGoal, games: GameRecord[], speed: GoalSpeed): ModeGoal {
  if (g.from > 0) return g;
  const pts = ratingSeries(games, speed);
  const before = pts.filter((p) => p.t <= g.start).at(-1);
  return { ...g, from: (before ?? pts[0])?.rating ?? 0 };
}
