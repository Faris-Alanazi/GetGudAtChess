// Real timings. Every analysed game saves what it took (GameAnalysis.timing, core/runner.ts and ui/analyse/oneGame.ts);
// this file turns them into the time estimates the app shows: the Settings engine card, the Analyse page and the time
// left of a run. Without saved timings it reads a past run's pace from when its games were saved; without that, the
// caller falls back to "Test my computer" (engine/estimate.ts).
import type { AnalysisTiming } from '../contracts/types';
import type { EngineKind } from './files';
import { allGamesSeconds, type AllCounts, type BenchResult } from './estimate';
import { searchStamp, type Strength } from './presets';

/** The hourly rest of long runs (ui/analyse/runStore.ts REST_PLAN): its time is part of an estimate. */
export interface RestPlanLike { everyMs: number; forMs: number }

/**
 * What a pace is for: the engine and the strength. The grading lines do not change it: the same nodes take the same
 * time (measured: 0.66 s and 0.63 s a first look at Standard with today's lines and with 5).
 */
export interface PaceChoice { engine: EngineKind; strength: Strength }

/** How fast this computer analyses with one choice. */
export interface Pace {
  /** Engine time (one engine) per game position, in ms, for the number of engines asked about. */
  msPerPosition: number;
  /** Games behind it. */
  games: number;
  /** Saved timings of analysed games, or the saving times of a past run that kept none. */
  from: 'timings' | 'stamps';
}

/**
 * How much of a lone engine's speed each engine keeps when `n` run at once on `cores` logical cores. Up to one engine
 * per physical core (taken as half the logical ones) nothing is lost; past that, two engines share a core and the
 * pair does about 1.25 times the work of one.
 */
export function speedShare(n: number, cores: number): number {
  const k = Math.max(1, Math.min(Math.floor(n), Math.max(1, cores)));
  const physical = Math.max(1, Math.floor(cores / 2));
  if (k <= physical) return 1;
  return (physical + (k - physical) * 0.25) / k;
}

/** A pace measured with `from` engines at once, as it would be with `to` engines at once. */
export function rescale(msPerPosition: number, from: number, to: number, cores: number): number {
  return (msPerPosition * speedShare(from, cores)) / speedShare(to, cores);
}

/** The timings of one choice: same engine and strength, whatever the grading lines. */
export function timingsFor(saved: Iterable<{ timing?: AnalysisTiming }>, c: PaceChoice): AnalysisTiming[] {
  const out: AnalysisTiming[] = [];
  for (const a of saved) {
    const t = a.timing;
    if (!t || t.engine !== c.engine || t.strength !== c.strength) continue;
    if (!(t.ms > 0) || !(t.positions > 0)) continue;
    out.push(t);
  }
  return out;
}

/** Engine time per game position from saved timings, as it would be with `engines` at once; null without any. */
export function paceFromTimings(list: AnalysisTiming[], engines: number, cores: number): Pace | null {
  if (!list.length) return null;
  // the timings made with the same number of engines say it best; the others are rescaled
  const same = list.filter((t) => t.engines === engines);
  const use = same.length >= 3 ? same : list;
  let ms = 0;
  let positions = 0;
  for (const t of use) {
    ms += rescale(t.ms, t.engines || 1, engines, cores);
    positions += t.positions;
  }
  return { msPerPosition: ms / positions, games: use.length, from: 'timings' };
}

/**
 * A past run's pace, from when its games were saved (for runs that saved no timings):
 * the games of one sitting (no gap longer than a rest and half an hour) in the order they were saved. The run's first
 * `engines` games (one per engine) all started at its start, which is unknown, so they are left out and the time counts
 * from the last of them; the hourly rests inside the sitting are taken off. Gives the wall time per game position with
 * all of that run's engines together, or null with fewer than `minGames` games after the left-out ones.
 */
export function paceFromStamps(
  saved: { at: number; positions: number }[],
  rest: RestPlanLike,
  engines = 1,
  minGames = 5,
): { wallMsPerPosition: number; games: number } | null {
  const list = saved.filter((x) => x.at > 0 && x.positions > 0).sort((a, b) => a.at - b.at);
  const gap = rest.forMs + 30 * 60_000;
  const skip = Math.max(1, Math.floor(engines) || 1);
  let best: { wallMsPerPosition: number; games: number } | null = null;
  let start = 0;
  for (let i = 1; i <= list.length; i++) {
    if (i < list.length && list[i].at - list[i - 1].at <= gap) continue;
    const s = list.slice(start, i);
    start = i;
    if (s.length - skip < minGames) continue;
    const span = s[s.length - 1].at - s[skip - 1].at;
    const positions = s.slice(skip).reduce((n, x) => n + x.positions, 0);
    const work = span - Math.floor(span / (rest.everyMs + rest.forMs)) * rest.forMs;
    if (work <= 0 || positions <= 0) continue;
    if (!best || s.length > best.games) best = { wallMsPerPosition: work / positions, games: s.length };
  }
  return best;
}

/** The time of the hourly rests in a run of `workMs` (one rest after every full stretch of work). */
export function restMs(workMs: number, rest: RestPlanLike | undefined): number {
  if (!rest || rest.everyMs <= 0) return 0;
  return Math.floor(Math.max(0, workMs - 1) / rest.everyMs) * rest.forMs;
}

/**
 * Wall time of a run: `positions` of each game, `msPerPosition` per position for one engine, `engines` at once.
 * One game per engine, or a game's share of the engines when there are fewer games than engines (core/runner.ts);
 * the longest game sets a floor. The hourly rests are added.
 */
export function runMs(positions: number[], msPerPosition: number, engines: number, rest?: RestPlanLike): number {
  const games = positions.filter((p) => p > 0);
  if (!games.length) return 0;
  const n = Math.max(1, Math.floor(engines));
  const perGame = games.length < n ? Math.floor(n / games.length) : 1;
  const total = games.reduce((s, p) => s + p, 0) * msPerPosition;
  const longest = (Math.max(...games) * msPerPosition) / perGame;
  const work = Math.max(total / n, longest);
  return work + restMs(work, rest);
}

/** What an estimate reads from a saved analysis. */
export interface SavedLike { budgetVersion: string; analysedAt: number; timing?: AnalysisTiming; moves?: unknown[] }

/** An estimate and where its pace came from: saved timings, a past run's saving times, or "Test my computer". */
export interface RunEstimate { ms: number; from: 'timings' | 'stamps' | 'test' }

export interface EstimateInput {
  /** The positions (moves + 1) of every game to analyse. */
  positions: number[];
  /** Every saved analysis: their timings, and the saving times of runs that kept none. */
  saved: SavedLike[];
  engine: EngineKind;
  strength: Strength;
  /** The stamp an analysis with this engine and strength gets (engine/presets.ts stampFor); its grading lines are not read. */
  stamp: string;
  /** Engines at once for this run; the automatic number (what a past run without timings is taken to have used). */
  engines: number;
  autoEngines: number;
  /** Logical cores of this computer. */
  cores: number;
  rest?: RestPlanLike;
  /** "Test my computer" for this engine, and the counts of the same games it needs (engine/estimate.ts gameStats). */
  bench?: BenchResult | null;
  benchCounts?: AllCounts;
}

/**
 * The hourly rest a past run without timings is taken to have had: the app's rest (ui/analyse/runStore.ts REST_PLAN),
 * which was fixed then. It belongs to that run, so the rest setting of today does not change it.
 */
export const PAST_REST: RestPlanLike = { everyMs: 60 * 60_000, forMs: 5 * 60_000 };

/** The pace of a choice: saved timings (3 games or more), else a past run's saving times, else any saved timing. */
export function paceFor(i: Omit<EstimateInput, 'positions' | 'bench' | 'benchCounts'>): Pace | null {
  const timed = timingsFor(i.saved, { engine: i.engine, strength: i.strength });
  if (timed.length >= 3) return paceFromTimings(timed, i.engines, i.cores);
  const search = searchStamp(i.stamp);
  const old = i.saved
    .filter((a) => !a.timing && searchStamp(a.budgetVersion) === search)
    .map((a) => ({ at: a.analysedAt, positions: (a.moves?.length ?? 0) + 1 }));
  const past = paceFromStamps(old, PAST_REST, i.autoEngines);
  if (past) {
    const ms = rescale(past.wallMsPerPosition * i.autoEngines, i.autoEngines, i.engines, i.cores);
    return { msPerPosition: ms, games: past.games, from: 'stamps' };
  }
  return paceFromTimings(timed, i.engines, i.cores);
}

/** How long analysing these games takes, from the best pace there is; null when nothing is known yet. */
export function estimateRun(i: EstimateInput): RunEstimate | null {
  if (!i.positions.length) return { ms: 0, from: 'timings' };
  const pace = paceFor(i);
  if (pace) return { ms: runMs(i.positions, pace.msPerPosition, i.engines, i.rest), from: pace.from };
  if (i.bench && i.benchCounts) {
    // the test measured all its engines together; another number of engines changes the total speed
    const at = (n: number) => n * speedShare(n, i.cores);
    const work = allGamesSeconds(i.bench, i.strength, i.benchCounts) * 1000 * (at(i.bench.workers || i.engines) / at(i.engines));
    return { ms: work + restMs(work, i.rest), from: 'test' };
  }
  return null;
}
