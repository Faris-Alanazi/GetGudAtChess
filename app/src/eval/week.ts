// One week of his games for "This week" on the Progress page: how it went in each mode, what really changed against the
// eight weeks before (only what passes the chance test, so mostly nothing: one week is short), and its best and worst moment.
import type { GameAnalysis, GameRecord, MoveRecord, SpotId } from '../contracts/types';
import type { Book } from '../core/openings';
import { isObvious, specialsOf } from '../core/special';
import { compareTimes, type SummaryItem } from './compare';
import { gameParts } from './gameParts';
import { countsForEvaluation, eligibleGames } from './matrix';
import { isSpotId } from './spots';
import { mondayOf, ratingRange } from './weekly';

/** Fewer games than this in the week, or than BASE_MIN in the weeks before, are not compared. */
export const WEEK_MIN = 10;
const BASE_MIN = 15;
const BASE_WEEKS = 8;
/** How often the ten numbers of a week speak when nothing changed: stricter than a month, there are four weeks in one. */
const WEEK_LEVEL = 0.05;

/** One of his moves, and why it is on the page. */
export interface WeekMoment { game: GameRecord; move: MoveRecord; kind: 'worst' | 'brilliant' | 'great' | 'found'; spot?: SpotId }
export interface WeekSpeed {
  speed: 'rapid' | 'blitz';
  /** Analysed games that count. */
  games: number; won: number; drawn: number; lost: number;
  rating?: { start: number; end: number };
  /** What really changed; null: too few games to look. */
  changed: SummaryItem[] | null;
}
export interface WeekReview {
  from: number;
  to: number;
  speeds: WeekSpeed[];
  /** Games of the week that count and still wait for the engine. */
  waiting: number;
  best: WeekMoment | null;
  worst: WeekMoment | null;
}

/** The week `back` weeks ago (0: the one of now), Monday to Monday. */
export function weekSpan(now: number, back: number): { from: number; to: number } {
  const m = mondayOf(now);
  const at = (weeks: number) => new Date(m.getFullYear(), m.getMonth(), m.getDate() + 7 * weeks).getTime();
  return { from: at(-back), to: at(1 - back) };
}

export function weekReview(games: GameRecord[], analyses: Record<string, GameAnalysis>, from: number, to: number, book?: Book | null): WeekReview {
  const inWeek = (g: GameRecord) => g.playedAt >= from && g.playedAt < to;
  const week = eligibleGames(games, analyses, 'all').filter(inWeek).sort((a, b) => b.playedAt - a.playedAt);
  const f = new Date(from);
  const base = new Date(f.getFullYear(), f.getMonth(), f.getDate() - 7 * BASE_WEEKS).getTime();

  const speeds = (['rapid', 'blitz'] as const).flatMap((speed): WeekSpeed[] => {
    const now = week.filter((g) => g.speed === speed);
    if (!now.length) return [];
    const n = (r: GameRecord['result']) => now.filter((g) => g.result === r).length;
    const before = eligibleGames(games, analyses, speed).filter((g) => g.playedAt >= base && g.playedAt < from);
    let changed: SummaryItem[] | null = null;
    if (now.length >= WEEK_MIN && before.length >= BASE_MIN) {
      const pieces = new Map([...before, ...now].map((g) => [g.id, gameParts(g, analyses[g.id], book)]));
      const c = compareTimes(before, now, pieces, WEEK_LEVEL);
      changed = [...c.main.filter((x) => x.verdict), ...c.spots];
    }
    const rating = ratingRange(games, from, to, speed);
    return [{ speed, games: now.length, won: n('win'), drawn: n('draw'), lost: n('loss'), ...(rating ? { rating } : {}), changed }];
  });

  return {
    from, to, speeds,
    waiting: games.filter((g) => inWeek(g) && countsForEvaluation(g) && !analyses[g.id]).length,
    best: bestOf(week, analyses),
    worst: worstOf(week, analyses),
  };
}

function worstOf(week: GameRecord[], analyses: Record<string, GameAnalysis>): WeekMoment | null {
  let worst: { m: WeekMoment; cost: number } | null = null;
  for (const game of week) {
    for (const e of analyses[game.id].ledger) {
      if (worst && e.cost <= worst.cost) continue;
      const move = analyses[game.id].moves.find((x) => x.ply === e.ply);
      if (move) worst = { cost: e.cost, m: { game, move, kind: 'worst', ...(e.spot && isSpotId(e.spot) ? { spot: e.spot } : {}) } };
    }
  }
  return worst?.m ?? null;
}

/** A Brilliant move, else the Great one that was worth the most, else the clearest win he found that was not the obvious move. */
function bestOf(week: GameRecord[], analyses: Record<string, GameAnalysis>): WeekMoment | null {
  let best: { m: WeekMoment; rank: number; gap: number } | null = null;
  const offer = (m: WeekMoment, rank: number, gap: number) => {
    if (!best || rank > best.rank || (rank === best.rank && gap > best.gap)) best = { m, rank, gap };
  };
  for (const game of week) {
    const a = analyses[game.id];
    const special = specialsOf(a);
    const found = new Set(a.chances.filter((c) => c.kind === 'winning_shot' && c.found).map((c) => c.ply));
    for (const [i, move] of a.moves.entries()) {
      if (!move.isPlayer) continue;
      const mark = special.get(move.ply);
      if (mark) offer({ game, move, kind: mark }, mark === 'brilliant' ? 3 : 2, move.specialWhy?.altGap ?? 0);
      else if (found.has(move.ply) && !isObvious(move.fenBefore, move.uci, a.moves[i - 1])) offer({ game, move, kind: 'found' }, 1, move.winBefore - (move.secondWin ?? move.winBefore));
    }
  }
  return (best as { m: WeekMoment } | null)?.m ?? null;
}
