// Month by month, for blitz or for rapid (never mixed): everything the Progress page measures, for each of the last six
// calendar months, from the saved analyses only (no engine runs).
//
// Better and worse are only said when they pass the chance test (eval/chance.ts): his playing days are dealt out again
// between the two times, and the real change must be one that luck hardly ever makes.
// - A word in the table (a month against the one before): luck alone makes such a change less than 1 time in 100. The
//   table has about 100 boxes, so about one false word at most.
// - The summary (the latest month against the three before): ten main numbers tested together (eval/compare.ts). When
//   nothing changed, the whole list stays silent about 9 times in 10.
// And only when the clock allows it (eval/sameClock.ts): with more time everything looks better.
// monthly.test.ts shuffles made-up games to prove both.
import type { GameAnalysis, GameRecord, SpotId } from '../contracts/types';
import { MIN_PHASE_WEEK_MOVES, WEEK_THIN_GAMES } from '../contracts/config';
import type { Book } from '../core/openings';
import { EVENTS_VERSION } from '../core/events';
import { chanceOfChange, type ChanceGame } from './chance';
import { MAIN, compareTimes, type Compared, type MonthUnit, type Trend } from './compare';
import { ratingSeries } from './forecast';
import { gameParts, type GameParts } from './gameParts';
import { computeMatrix, countsForEvaluation, eligibleGames } from './matrix';
import { COUNTS } from './names';
import { clockAllows, clockChange } from './sameClock';
import { SPOT_LIST } from './spots';

export const MONTHS_SHOWN = 6;
/** A month with fewer analysed games than this is "few games": shown, never compared. */
export const FEW_GAMES = WEEK_THIN_GAMES;
/** The summary is about the latest month with at least this many games: the first days of a month say nothing yet. */
export const SUMMARY_MIN_GAMES = 15;
/** How many months before it the summary compares with. */
export const SUMMARY_BASE_MONTHS = 3;
/** "better" or "worse" in the table: luck alone makes such a change less often than this. */
const WORD_CHANCE = 0.01;

export type MonthlySpeed = 'blitz' | 'rapid';
export interface Month { id: string; from: number; to: number; games: number; few: boolean }
export interface MonthCell {
  value: number | null;
  /** Enough behind the number to compare it (enough examples, enough moves). */
  solid: boolean;
  /** Against the month before; null when either month cannot be compared or the change can be luck. */
  trend: Trend;
}
export type MonthGroup = 'results' | 'accuracy' | 'mistakes' | 'spots' | string;
export interface MonthRow {
  id: string;
  group: MonthGroup;
  name: string;
  unit: MonthUnit;
  /** null: neither way is better (the number of games). */
  higherIsBetter: boolean | null;
  /** For a weak spot: its id, so the page can show its question's dot. */
  spot?: SpotId;
  cells: MonthCell[];
}
export interface MonthTable { months: Month[]; rows: MonthRow[]; summary: MonthSummary | null }

export interface MonthSummary extends Compared {
  /** The month it is about, and its games. */
  month: Month;
  /** The months it is compared with, and their games. */
  baseMonths: number;
  baseGames: number;
}

/** The speed he plays the most now, from his latest 50 counted games: where a page that never mixes the two begins. */
export function mostPlayed(games: GameRecord[]): MonthlySpeed {
  const latest = games.filter(countsForEvaluation).sort((a, b) => b.playedAt - a.playedAt).slice(0, 50);
  return latest.filter((g) => g.speed === 'blitz').length * 2 > latest.length ? 'blitz' : 'rapid';
}

/** "2026-12" for a time in December 2026, local time. */
export function monthIdOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The last MONTHS_SHOWN calendar months, oldest first, ending with the month holding `now`. */
function lastMonths(now: number): { id: string; from: number; to: number }[] {
  const d = new Date(now);
  return Array.from({ length: MONTHS_SHOWN }, (_, i) => {
    const from = new Date(d.getFullYear(), d.getMonth() - (MONTHS_SHOWN - 1 - i), 1).getTime();
    const f = new Date(from);
    return { id: monthIdOf(from), from, to: new Date(f.getFullYear(), f.getMonth() + 1, 1).getTime() };
  });
}

const solidCell = (value: number | null, solid = true): MonthCell => ({ value, solid: solid && value !== null, trend: null });

/** The rating after the last rated game of [from, to) at one speed, analysed or not. */
function ratingAt(games: GameRecord[], speed: 'blitz' | 'rapid', from: number, to: number): number | null {
  let best: GameRecord | undefined;
  for (const g of games) {
    if (g.speed !== speed || !g.rated || g.playerRating === undefined || g.playedAt < from || g.playedAt >= to) continue;
    if (!best || g.playedAt > best.playedAt) best = g;
  }
  return best ? (best.playerRating as number) : null;
}

/** The months of the table, and the counted games of each. */
function byMonth(games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: MonthlySpeed, now: number): { months: Month[]; perMonth: GameRecord[][] } {
  const eligible = eligibleGames(games, analyses, speed);
  const spans = lastMonths(now);
  const perMonth = spans.map((s) => eligible.filter((g) => g.playedAt >= s.from && g.playedAt < s.to));
  return { months: spans.map((s, i) => ({ ...s, games: perMonth[i].length, few: perMonth[i].length < FEW_GAMES })), perMonth };
}

/** Only the summary of the table: what really changed in the latest month. For the Overview, which shows no table. */
export function monthSummary(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: MonthlySpeed, now: number, book?: Book | null,
): MonthSummary | null {
  const { months, perMonth } = byMonth(games, analyses, speed, now);
  return summaryOf(months, perMonth, new Map(perMonth.flat().map((g) => [g.id, gameParts(g, analyses[g.id], book)])));
}

/**
 * The month-by-month table of one speed: one column per month, one row per thing measured. Every game counts the same (no
 * recency weights). `book`: the known openings, so book moves are not counted as slips (eval/matrix.ts).
 */
export function monthlyTable(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: MonthlySpeed, now: number, book?: Book | null,
): MonthTable {
  const { months, perMonth } = byMonth(games, analyses, speed, now);
  const matrices = perMonth.map((list) => (list.length ? computeMatrix(list, analyses, { speed, weighted: false, book }) : null));

  const rows: MonthRow[] = [];
  const add = (r: Omit<MonthRow, 'cells'>, cells: MonthCell[]) => rows.push({ ...r, cells });

  // results
  add({ id: 'games', group: 'results', name: 'Games', unit: 'count', higherIsBetter: null },
    perMonth.map((l) => solidCell(l.length || null)));
  add({ id: 'score', group: 'results', name: 'Points scored', unit: 'percent', higherIsBetter: true },
    perMonth.map((l) => solidCell(l.length
      ? (100 * l.reduce((s, g) => s + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0)) / l.length
      : null)));
  add({ id: `rating:${speed}`, group: 'results', name: speed === 'blitz' ? 'Blitz rating' : 'Rapid rating', unit: 'rating', higherIsBetter: true },
    months.map((s) => solidCell(ratingAt(games, speed, s.from, s.to))));

  // accuracy: the whole game, then by part of the game
  add({ id: 'accuracy', group: 'accuracy', name: 'Accuracy', unit: 'percent', higherIsBetter: true },
    matrices.map((m) => solidCell(m?.headline.accuracy ?? null)));
  const skillOf = (i: number, id: string) => matrices[i]?.umbrellas.flatMap((u) => u.skills).find((s) => s.id === id);
  const PHASES: [string, string][] = [['opening_accuracy', 'Opening'], ['middlegame_accuracy', 'Middle game'], ['endgame_accuracy', 'Endgame']];
  for (const [id, name] of PHASES) {
    add({ id, group: 'accuracy', name, unit: 'percent', higherIsBetter: true }, months.map((_, i) => {
      const s = skillOf(i, id);
      if (!s || s.status === 'none') return solidCell(null);
      return solidCell(s.value, s.status === 'ok' && (s.moves === undefined || s.moves >= MIN_PHASE_WEEK_MOVES));
    }));
  }

  // mistakes a game, named as the marks on the game review are (Blunder, Mistake, Inaccuracy, Missed chance)
  const KINDS = [
    ['blunder', 'blunders', 'Blunders'], ['mistake', 'mistakes', 'Mistakes'],
    ['inaccuracy', 'inaccuracies', 'Inaccuracies'], ['miss', 'misses', 'Missed chances'],
  ] as const;
  for (const [k, id, name] of KINDS) {
    add({ id, group: 'mistakes', name, unit: 'perGame', higherIsBetter: false },
      matrices.map((m) => solidCell(m ? m.headline.mistakesPerGame[k] : null)));
  }

  // weak spots, times a game: only games counted with the current rules carry their kind
  const counted = perMonth.map((l) => l.filter((g) => analyses[g.id]?.eventsVersion === EVENTS_VERSION));
  const tally = counted.map((l) => {
    const m = new Map<SpotId, number>();
    for (const g of l) for (const e of analyses[g.id].ledger) if (e.spot) m.set(e.spot, (m.get(e.spot) ?? 0) + 1);
    return m;
  });
  for (const info of SPOT_LIST) {
    if (!info.named || !tally.some((m) => m.has(info.id))) continue;
    add({ id: `spot:${info.id}`, group: 'spots', name: info.name, unit: 'perGame', higherIsBetter: false, spot: info.id },
      counted.map((l, i) => solidCell(l.length ? (tally[i].get(info.id) ?? 0) / l.length : null)));
  }

  // everything else the evaluation measures, by its group. A number of the summary has the same name and direction here.
  const used = new Set(PHASES.map(([id]) => id));
  const first = matrices.find((m) => m);
  for (const u of first?.umbrellas ?? []) {
    for (const s0 of u.skills) {
      if (used.has(s0.id)) continue;
      const main = MAIN.find((m) => m.part === s0.id);
      const { name, unit, higherIsBetter } = main ?? { ...s0, name: COUNTS[s0.id] ?? s0.name };
      add({ id: s0.id, group: u.id, name, unit, higherIsBetter }, months.map((_, i) => {
        const s = skillOf(i, s0.id);
        if (!s || s.status === 'none') return solidCell(null);
        return solidCell(main?.flip && s.value !== null ? 100 - s.value : s.value, s.status === 'ok');
      }));
    }
  }

  // a few-games month is never solid; then each cell against the month before
  const pieces = new Map(perMonth.flat().map((g) => [g.id, gameParts(g, analyses[g.id], book)]));
  for (const r of rows) r.cells.forEach((c, i) => { if (months[i].few) c.solid = false; });
  for (let i = 1; i < months.length; i++) {
    if (months[i].few || months[i - 1].few) continue;
    const clock = clockChange(perMonth[i - 1], perMonth[i]);
    const tested = rows.filter((r) => r.higherIsBetter !== null && r.cells[i].solid && r.cells[i - 1].solid && r.unit !== 'rating');
    const of = (l: GameRecord[]): ChanceGame[] => l.map((g) => ({ at: g.playedAt, parts: tested.map((r) => pieces.get(g.id)!.get(r.id)) }));
    const luck = chanceOfChange(of(perMonth[i - 1]), of(perMonth[i]), tested.length, { shuffles: 999, seed: i });
    tested.forEach((r, k) => {
      if (luck[k] >= WORD_CHANCE) return;
      const better = ((r.cells[i].value as number) > (r.cells[i - 1].value as number)) === r.higherIsBetter;
      if (clockAllows(clock, better)) r.cells[i].trend = better ? 'better' : 'worse';
    });
    const rating = rows.find((r) => r.unit === 'rating');
    if (rating) rating.cells[i].trend = ratingTrend(games, speed, rating.cells[i - 1].value, rating.cells[i].value, months[i]);
  }
  return {
    months,
    rows: rows.filter((r) => r.cells.some((c) => c.value !== null)),
    summary: summaryOf(months, perMonth, pieces),
  };
}

/**
 * A rating is a sum of steps, one a game. The change of a month is more than luck when steps that go up and down by chance
 * would hardly ever add up to it (as in eval/forecast.ts): 2.58 spreads, the same 1 time in 100 as every other word.
 */
function ratingTrend(games: GameRecord[], speed: MonthlySpeed, before: number | null, now: number | null, m: Month): Trend {
  if (before === null || now === null) return null;
  const pts = ratingSeries(games, speed).filter((p) => p.t < m.to);
  const n = pts.filter((p) => p.t >= m.from).length;
  const steps = pts.slice(1).map((p, i) => p.rating - pts[i].rating);
  if (n < FEW_GAMES || steps.length < FEW_GAMES) return null;
  const mean = steps.reduce((s, d) => s + d, 0) / steps.length;
  const spread = Math.sqrt(steps.reduce((s, d) => s + (d - mean) ** 2, 0) / (steps.length - 1));
  return Math.abs(now - before) > 2.58 * spread * Math.sqrt(n) ? (now > before ? 'better' : 'worse') : null;
}

/** The latest month with enough games against the months before it; null when there is nothing to compare. */
function summaryOf(months: Month[], perMonth: GameRecord[][], pieces: Map<string, GameParts>): MonthSummary | null {
  let last = months.length - 1;
  while (last > 0 && months[last].games < SUMMARY_MIN_GAMES) last--;
  if (last <= 0) return null;
  const base = months.map((_, i) => i).filter((i) => i < last && i >= last - SUMMARY_BASE_MONTHS && !months[i].few);
  if (!base.length) return null;
  const before = base.flatMap((i) => perMonth[i]);
  return { month: months[last], baseMonths: base.length, baseGames: before.length, ...compareTimes(before, perMonth[last], pieces) };
}
