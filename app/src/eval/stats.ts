import type { GameRecord } from '../contracts/types';

/** Wilson score interval for a rate. Returns 0..1 bounds. */
export function wilson(successes: number, n: number, z = 1.645): { low: number; high: number } {
  if (!(n > 0)) return { low: 0, high: 1 };
  const p = Math.min(1, Math.max(0, successes / n));
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** Newest game has weight 1; the k-th newest has 0.5^(k / halfLife). */
export function gameWeights(games: GameRecord[], halfLife: number): Map<string, number> {
  const sorted = [...games].sort((a, b) => b.playedAt - a.playedAt);
  const out = new Map<string, number>();
  sorted.forEach((g, k) => out.set(g.id, Math.pow(0.5, k / halfLife)));
  return out;
}

/** A weighted sample: weight w and value x. */
export interface Sample { w: number; x: number; }

export function weightedMean(s: Sample[]): number | null {
  let sw = 0, sx = 0;
  for (const { w, x } of s) { sw += w; sx += w * x; }
  return sw > 0 ? sx / sw : null;
}

/** Effective sample size (Σw)² / Σw². */
export function effectiveN(s: Sample[]): number {
  let sw = 0, sw2 = 0;
  for (const { w } of s) { sw += w; sw2 += w * w; }
  return sw2 > 0 ? (sw * sw) / sw2 : 0;
}

export function weightedStd(s: Sample[]): number | null {
  const m = weightedMean(s);
  if (m === null) return null;
  let sw = 0, sv = 0;
  for (const { w, x } of s) { sw += w; sv += w * (x - m) * (x - m); }
  return Math.sqrt(sv / sw);
}

/** How often luck alone lands at least `z` standard errors away, to either side: 1 at 0, about 0.05 at 1.96. */
export function luckOf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  return ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
}
