import type { GameAnalysis, GameRecord, ProfileSpeed, WeeklyEvaluation } from '../contracts/types';
import { MIN_PHASE_WEEK_MOVES, WEEK_THIN_GAMES } from '../contracts/config';
import type { Book } from '../core/openings';
import { allSkills, computeMatrix, eligibleGames } from './matrix';
import { topLeaks } from './leaks';
import { topSpots } from './spots';

/** Monday 00:00 local time of the week holding t. */
export function mondayOf(t: number): Date {
  const d = new Date(t);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
}

/** ISO week in local time, e.g. "2026-W47". */
export function weekIdOf(t: number): string {
  const mon = mondayOf(t);
  const thu = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
  const year = thu.getFullYear();
  const firstMon = mondayOf(new Date(year, 0, 4).getTime());
  const week = 1 + Math.round((mon.getTime() - firstMon.getTime()) / (7 * 86_400_000));
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
 * A week's rating at one speed. A game's saved rating is the one AFTER it, so the week starts from the last rated
 * game before its Monday (or, with none, after its first game) and ends after its last. Every rated game of that
 * speed counts, analysed or not, short or not.
 */
export function ratingRange(all: GameRecord[], from: number, to: number, speed: 'blitz' | 'rapid'): { start: number; end: number } | undefined {
  const rated = all
    .filter((g) => g.speed === speed && g.rated && g.playerRating !== undefined)
    .sort((a, b) => a.playedAt - b.playedAt);
  const inWeek = rated.filter((g) => g.playedAt >= from && g.playedAt < to);
  if (!inWeek.length) return undefined;
  const before = rated.filter((g) => g.playedAt < from).pop();
  return { start: (before ?? inWeek[0]).playerRating as number, end: inWeek[inWeek.length - 1].playerRating as number };
}

/** A part-of-game accuracy from too few moves that week (fewer than MIN_PHASE_WEEK_MOVES) is mostly luck. */
const tooFewMoves = (s: { moves?: number }): boolean => s.moves !== undefined && s.moves < MIN_PHASE_WEEK_MOVES;

/**
 * One evaluation per week that has eligible games, newest first. `book`: the list of known openings, so that book
 * moves are not counted as slips (eval/matrix.ts).
 */
export function weeklyEvaluations(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed, book?: Book | null,
): WeeklyEvaluation[] {
  const eligible = eligibleGames(games, analyses, speed);
  const groups = new Map<number, GameRecord[]>();
  for (const g of eligible) {
    const key = mondayOf(g.playedAt).getTime();
    const list = groups.get(key) ?? [];
    list.push(g);
    groups.set(key, list);
  }
  const overall = topLeaks(eligible, analyses, { speed, limit: 3 });
  const keys = [...groups.keys()].sort((a, b) => a - b); // oldest first

  const out: WeeklyEvaluation[] = [];
  let prev: WeeklyEvaluation | undefined;
  for (const from of keys) {
    const wk = groups.get(from) as GameRecord[];
    const f = new Date(from);
    const to = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 7).getTime();
    const matrix = computeMatrix(wk, analyses, { speed, weighted: false, book });
    const leaks = topLeaks(wk, analyses, { speed, weighted: false });

    const changes: WeeklyEvaluation['changes'] = [];
    if (prev) {
      const before = new Map(allSkills(prev.matrix).map((s) => [s.id, s]));
      for (const s of allSkills(matrix)) {
        const p = before.get(s.id);
        if (!p || p.status === 'none' || s.status === 'none' || p.value === null || s.value === null) continue;
        if (tooFewMoves(s) || tooFewMoves(p)) continue;
        changes.push({ skillId: s.id, name: s.name, from: p.value, to: s.value, unit: s.unit, higherIsBetter: s.higherIsBetter });
      }
    }

    const focus: WeeklyEvaluation['focus'] = leaks
      .filter((l) => l.n >= 2)
      .slice(0, 3)
      .map((l) => ({
        cause: l.cause,
        name: l.name,
        reason: `This cost you about ${Math.round(l.costPerGame)} winning-chance points per game this week.`,
      }));
    if (focus.length === 0) {
      for (const l of overall) {
        focus.push({ cause: l.cause, name: l.name, reason: 'This is one of your biggest leaks overall.' });
      }
    }

    const rating: WeeklyEvaluation['rating'] = {};
    if (speed !== 'rapid') {
      const bl = ratingRange(games, from, to, 'blitz');
      if (bl) rating.blitz = bl;
    }
    if (speed !== 'blitz') {
      const ra = ratingRange(games, from, to, 'rapid');
      if (ra) rating.rapid = ra;
    }

    const ev: WeeklyEvaluation = {
      weekId: weekIdOf(from), from, to, games: wk.length, thin: wk.length < WEEK_THIN_GAMES,
      matrix, leaks, rating, changes, focus,
    };
    const topSpot = topSpots(wk, analyses, { speed, weighted: false, named: true, limit: 1 })[0]?.spot;
    if (topSpot) ev.topSpot = topSpot;
    out.push(ev);
    prev = ev;
  }
  return out.reverse();
}
