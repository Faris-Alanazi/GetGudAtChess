import type { EngineKind } from './files';
import { budgetsFor, type Strength } from './presets';

/** What "Test my computer" saves: speeds in nodes a second. */
export interface BenchResult {
  engine: EngineKind;
  workers: number;
  at: number;
  /** All engines together, positions at the first-look budget. */
  firstNps: number;
  /** All engines together, positions at the deep-look budget. */
  deepNps: number;
  /** One engine alone, by line count (1 and 5 measured; others in between). */
  oneNps: Record<number, number>;
  /** Real runs against this estimate (1 until a real run says otherwise). */
  factor: number;
}

export interface GameCounts { positions: number; deep: number }
export interface AllCounts extends GameCounts { games: number }

/** Share of positions that get the deep look in a game never analysed (426 saved games: 10436 of 27525). */
export const DEEP_SHARE = 0.38;

function oneEngineNps(b: BenchResult, lines: number): number {
  const keys = Object.keys(b.oneNps).map(Number).sort((x, y) => x - y);
  if (b.oneNps[lines]) return b.oneNps[lines];
  const lo = [...keys].reverse().find((k) => k < lines) ?? keys[0];
  const hi = keys.find((k) => k > lines) ?? keys[keys.length - 1];
  if (lo === hi) return b.oneNps[lo];
  const t = (lines - lo) / (hi - lo);
  // time is what adds up, so interpolate the time per node
  return 1 / ((1 - t) / b.oneNps[lo] + t / b.oneNps[hi]);
}

/** One position, one engine, the deep-look budget of `strength` with `lines` lines. */
export function positionSeconds(b: BenchResult, strength: Strength, lines: number): number {
  return budgetsFor(strength).pass2Nodes / oneEngineNps(b, lines);
}

/** One whole game on all engines. */
export function gameSeconds(b: BenchResult, strength: Strength, c: GameCounts): number {
  const n = budgetsFor(strength);
  return ((c.positions * n.pass1Nodes) / b.firstNps + (c.deep * n.pass2Nodes) / b.deepNps) * b.factor;
}

export function allGamesSeconds(b: BenchResult, strength: Strength, c: AllCounts): number {
  return gameSeconds(b, strength, c);
}

/** The real counts of the saved games (positions = moves + 1); games never analysed are estimated. */
export function gameStats(
  games: { id: string; plyCount: number }[],
  analyses: Record<string, { moves?: { deep?: boolean }[] } | undefined>,
): AllCounts {
  let positions = 0;
  let deep = 0;
  let count = 0;
  for (const g of games) {
    if (g.plyCount <= 0) continue;
    count++;
    const moves = analyses[g.id]?.moves;
    if (moves?.length) {
      positions += moves.length + 1;
      deep += moves.filter((m) => m.deep).length;
    } else {
      positions += g.plyCount + 1;
      deep += Math.round((g.plyCount + 1) * DEEP_SHARE);
    }
  }
  return { games: count, positions, deep };
}

/** A duration in a few characters: 0.2 s, 13 s, 3 min, 1 h 12 min, 30 h. */
export function formatDuration(s: number): string {
  if (s < 10) return `${Math.round(s * 10) / 10} s`;
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  const total = Math.round(s / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h >= 10 || m === 0 ? `${Math.round(s / 3600)} h` : `${h} h ${m} min`;
}
