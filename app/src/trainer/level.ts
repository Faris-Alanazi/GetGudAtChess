// His puzzle level, worked out from every saved answer: how hard a puzzle he solves half the time, on the scale of the
// puzzle collection. The chance to solve one is 1 / (1 + 10^((puzzle - level) / 400)), as in every rating system. The level is
// the average of all levels that fit his answers, each weighed by how well it fits, starting from 1100 give or take 300; an
// answer counts half after 60 days. It is worked out anew from the answers each time, so nothing can drift, and one bad day
// cannot run away with it.
import type { RushRun, RushTheme } from '../rush/types';
import type { Level, ThemeLevel, TrainerAnswer } from './types';

export const LEVEL = {
  start: 1100, startSd: 300, halfLifeDays: 60,
  /** A kind of puzzle starts from his overall level, this much either way, and is shown from this many answers. */
  themeSd: 150, themeMin: 8,
  /** Practice picks puzzles this much under his level: about 80% right. */
  practiceUnder: 240, practiceSpread: 150,
} as const;

const DAY = 86_400_000;
/** The levels that are tried: from 100 to 3000, every 20 points. */
const GRID = Array.from({ length: 146 }, (_, i) => 100 + 20 * i);
/** Answers this old weigh under 1%: left out. */
const TOO_OLD_DAYS = LEVEL.halfLifeDays * 7;

/** One answer the level can use: a puzzle with a known rating. */
export interface RatedAnswer { itemId: string; at: number; ok: boolean; rating: number; themes: RushTheme[] }

/** 10^(-level / 400) for every level that is tried: one multiplication then gives the odds, which keeps a year of answers quick. */
const ODDS = GRID.map((level) => 10 ** (-level / 400));

function fit(answers: RatedAnswer[], now: number, start: number, startSd: number): Level {
  const used = answers.filter((a) => now - a.at < TOO_OLD_DAYS * DAY);
  if (!used.length) return { rating: Math.round(start), sd: startSd, n: 0 };
  const logs = GRID.map((level) => -((level - start) ** 2) / (2 * startSd ** 2));
  for (const a of used) {
    const weight = 0.5 ** (Math.max(0, now - a.at) / DAY / LEVEL.halfLifeDays);
    const rating = 10 ** (a.rating / 400);
    for (let i = 0; i < logs.length; i++) {
      // solved: log p = -log(1 + odds); not solved: log(1 - p) = log(odds) - log(1 + odds)
      const odds = rating * ODDS[i];
      logs[i] += weight * (a.ok ? -Math.log1p(odds) : Math.log(odds) - Math.log1p(odds));
    }
  }
  const top = Math.max(...logs);
  let all = 0;
  let mean = 0;
  let square = 0;
  GRID.forEach((level, i) => {
    const w = Math.exp(logs[i] - top);
    all += w;
    mean += w * level;
    square += w * level * level;
  });
  mean /= all;
  return { rating: Math.round(mean), sd: Math.round(Math.sqrt(Math.max(0, square / all - mean * mean))), n: used.length };
}

/** His level now. */
export const levelOf = (answers: RatedAnswer[], now: number): Level => fit(answers, now, LEVEL.start, LEVEL.startSd);

/** His level at one kind of puzzle: it starts from his overall level. */
export function themeLevelOf(answers: RatedAnswer[], theme: RushTheme, overall: Level, now: number): ThemeLevel {
  return { theme, ...fit(answers.filter((a) => a.themes.includes(theme)), now, overall.rating, LEVEL.themeSd) };
}

/** The kinds of puzzle with enough answers, the weakest first. */
export function themeLevels(answers: RatedAnswer[], overall: Level, now: number): ThemeLevel[] {
  const themes = [...new Set(answers.flatMap((a) => a.themes))].filter((t) => t !== 'other');
  return themes.map((t) => themeLevelOf(answers, t, overall, now))
    .filter((t) => t.n >= LEVEL.themeMin)
    .sort((a, b) => a.rating - b.rating || b.n - a.n);
}

/**
 * The answers his level stands on: puzzles of the collection (his own positions and the safe rounds have no known rating),
 * each puzzle once, the first time he saw it (the second time he may remember it). The rush runs from before the
 * trainer count as well; a run of the new kind (`start`) does not, because its answers are saved one by one.
 */
export function ratedAnswers(saved: TrainerAnswer[], runs: RushRun[]): RatedAnswer[] {
  const all: RatedAnswer[] = [];
  for (const a of saved) {
    if (a.kind === 'puzzle' && a.rating !== undefined) all.push({ itemId: a.itemId, at: a.at, ok: a.ok, rating: a.rating, themes: a.themes ?? [] });
  }
  for (const r of runs) {
    if (r.start !== undefined) continue;
    for (const i of r.items) if (i.source !== 'own') all.push({ itemId: i.puzzleId, at: r.at, ok: i.ok, rating: i.rating, themes: i.themes });
  }
  const first = new Map<string, RatedAnswer>();
  for (const a of all) {
    const old = first.get(a.itemId);
    if (!old || a.at < old.at) first.set(a.itemId, a);
  }
  return [...first.values()];
}

/** How hard the next practice puzzle should be: about 80% right, spread a little so they do not all feel the same. */
export function practiceRating(level: number, rng: () => number): number {
  return level - LEVEL.practiceUnder + LEVEL.practiceSpread * (rng() + rng() - 1);
}
