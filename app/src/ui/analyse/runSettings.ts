// The settings that shape an analysis, in plain words, and the time estimates the pages show (Settings, the Analyse
// page, the review's ⚙). The estimates come from the best pace there is (engine/timing.ts): the real timings saved with
// analysed games, a past run's saving times, then "Test my computer".
import type { GameAnalysis } from '../../contracts/types';
import { loadBench } from '../../engine/bench';
import { gameStats } from '../../engine/estimate';
import { budgetsFor, stampFor, type Budgets, type EngineChoice, type GradingLines, type Strength } from '../../engine/presets';
import { estimateRun, type RestPlanLike, type RunEstimate } from '../../engine/timing';
import { engineCountHere } from '../../engine/workers';

/** A search size for reading: 62.5k, 250k, 1M, 16M. */
export function nodesWords(n: number): string {
  if (n >= 1_000_000) return `${Math.round((n / 1_000_000) * 10) / 10}M`;
  return `${Math.round((n / 1000) * 10) / 10}k`;
}

const LOOK: Record<Strength, string> = { fast: 'a quick look', standard: 'the usual look', deep: 'a deeper look', maximum: 'the deepest look' };

/** The strength in plain words: what kind of look it is, and its search size ("4M positions a move, 16M on key moves"). */
export function strengthWords(s: Strength): { look: string; size: string } {
  const b = budgetsFor(s);
  return { look: LOOK[s], size: `${nodesWords(b.pass1Nodes)} positions a move, ${nodesWords(b.pass2Nodes)} on key moves` };
}

/** The lines the grading compares: "top 2 moves, 3 on key moves". */
export function linesWords(b: Pick<Budgets, 'pass1Lines' | 'pass2Lines'>): string {
  if (b.pass1Lines === b.pass2Lines) return `top ${b.pass1Lines} moves`;
  return `top ${b.pass1Lines} moves, ${b.pass2Lines} on key moves`;
}

/** The grading lines on a button: "Top 2–3", "Top 5". */
export const GRADING_LINES_LABEL: Record<GradingLines, string> = { 3: 'Top 2–3', 5: 'Top 5' };

/**
 * What a test on real games found, for under the setting: at the same search size 5 lines take the same time but
 * look less deep at each move, and a 4 times deeper search agreed with them less often.
 */
export const GRADING_LINES_NOTE: Record<GradingLines, string> = {
  3: 'The more accurate choice, tested on real games.',
  5: 'Same time, but each move gets a shallower look: a deeper check agreed with it less often than with Top 2–3.',
};

/** The hourly rest: "5-min rest every hour", or "no rest". */
export function restWords(rest: RestPlanLike | undefined): string {
  if (!rest) return 'no rest';
  const min = Math.round(rest.forMs / 60_000);
  const every = Math.round(rest.everyMs / 60_000);
  return `${min}-min rest every ${every === 60 ? 'hour' : `${every} min`}`;
}

/** Where an estimate's pace came from, for its tooltip. */
export const ESTIMATE_FROM: Record<RunEstimate['from'], string> = {
  timings: 'From the real time your analysed games took.',
  stamps: 'From the pace of your last long run.',
  test: 'From "Test my computer".',
};

const coresHere = () => (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2);

/**
 * How long analysing games of these sizes (their moves + 1) takes with this choice and number of engines, or null when
 * nothing is known yet (no timings, no past run, no computer test).
 */
export function estimatePositions(o: {
  positions: number[];
  analyses: Record<string, GameAnalysis | undefined>;
  choice: EngineChoice;
  engines: number;
  rest?: RestPlanLike;
  /** The games behind `positions`, for "Test my computer" (it needs their deep looks); the average game when left out. */
  games?: { id: string; plyCount: number }[];
}): RunEstimate | null {
  const bench = typeof localStorage !== 'undefined' ? loadBench(localStorage, o.choice.engine) : null;
  const games = o.games ?? o.positions.map((p, i) => ({ id: `estimate-${i}`, plyCount: p - 1 }));
  return estimateRun({
    positions: o.positions.filter((p) => p > 1),
    saved: Object.values(o.analyses).filter((a): a is GameAnalysis => !!a),
    engine: o.choice.engine,
    strength: o.choice.strength,
    stamp: stampFor(o.choice),
    engines: Math.max(1, o.engines),
    autoEngines: engineCountHere(o.choice.engine, 0),
    cores: coresHere(),
    rest: o.rest,
    bench,
    benchCounts: bench ? gameStats(games, o.analyses) : undefined,
  });
}

/** The same for a list of games. */
export function estimateGames(o: {
  games: { id: string; plyCount: number }[];
  analyses: Record<string, GameAnalysis | undefined>;
  choice: EngineChoice;
  engines: number;
  rest?: RestPlanLike;
}): RunEstimate | null {
  const games = o.games.filter((g) => g.plyCount > 0);
  return estimatePositions({ ...o, games, positions: games.map((g) => g.plyCount + 1) });
}
