// How well he knows each square, per side: White's view (White at the bottom) and Black's view are separate skills,
// with their own numbers and their own targets. Worked out from his saved Find-the-square answers, oldest first.
// Pure: the square picker (picker.ts), the move picker (movePicker.ts) and the progress part (progress.ts) read it.
//
// Per square: the answers (right ones and misses; a time-out is neither), a recent-weighted average time of the right
// answers, and a recent-weighted miss rate. Per side: his own target, the median of his square averages. "Slow" means
// slow for him, and the target comes down as he gets faster.
import type { Color } from '../contracts/types';
import { ALL_SQUARES } from './squares';
import { outcomeOf } from './timing';
import type { NotationAnswer } from './types';

/** The newest right answer's weight in a square's average time (an exponential moving average). */
export const SPEED_ALPHA = 0.3;
/** The newest answer's weight in a square's miss rate. */
export const MISS_ALPHA = 0.2;
/** One answer counts at most this many times his target, so one distraction does not wreck a square. */
export const CAP_X = 3;
/** His overall miss rate starts at 5%, as if he had already given 20 answers with one miss in them. */
const PRIOR_MISS = 0.05;
const PRIOR_N = 20;

export interface SquareSkill {
  /** Right answers and misses (time-outs are counted apart). */
  n: number;
  misses: number;
  timeouts: number;
  /** Recent-weighted average time of the right answers in ms; null before the first right answer. */
  avgMs: number | null;
  /** Recent-weighted share of misses, 0 to 1. It starts at his overall rate. */
  missRate: number;
  /** The side's answer count when this square was last asked; -1: never asked. */
  lastSeq: number;
}

export interface SideSkill {
  side: Color;
  /** All 64 squares, asked or not. */
  squares: Record<string, SquareSkill>;
  /** Answers on this side, time-outs too: the clock for how long ago a square came up. */
  seq: number;
  /** Right answers and misses. */
  n: number;
  misses: number;
  timeouts: number;
  /** His target on this side: the median of his square averages; null before any right answer. */
  targetMs: number | null;
  /** His overall miss rate on this side. */
  missRate: number;
}

export function emptySkill(side: Color): SideSkill {
  const squares: Record<string, SquareSkill> = {};
  for (const sq of ALL_SQUARES) squares[sq] = { n: 0, misses: 0, timeouts: 0, avgMs: null, missRate: PRIOR_MISS, lastSeq: -1 };
  return { side, squares, seq: 0, n: 0, misses: 0, timeouts: 0, targetMs: null, missRate: PRIOR_MISS };
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** One answer into a skill. It changes the skill, so only for one made here. */
function apply(s: SideSkill, a: NotationAnswer): void {
  const q = s.squares[a.target];
  if (!q || a.mode !== 'square' || a.side !== s.side) return;
  s.seq++;
  q.lastSeq = s.seq;
  const outcome = outcomeOf(a);
  if (outcome === 'timeout') {
    q.timeouts++;
    s.timeouts++;
    return;
  }
  const miss = outcome === 'miss';
  q.missRate = (q.n ? q.missRate : s.missRate) * (1 - MISS_ALPHA) + (miss ? MISS_ALPHA : 0);
  q.n++;
  s.n++;
  if (miss) {
    q.misses++;
    s.misses++;
  } else {
    const ms = s.targetMs == null ? a.ms : Math.min(a.ms, CAP_X * s.targetMs);
    q.avgMs = q.avgMs == null ? ms : q.avgMs + SPEED_ALPHA * (ms - q.avgMs);
    s.targetMs = median(ALL_SQUARES.flatMap((sq) => { const v = s.squares[sq].avgMs; return v == null ? [] : [v]; }));
  }
  s.missRate = (s.misses + PRIOR_MISS * PRIOR_N) / (s.n + PRIOR_N);
}

/** A side's skill from his answers, oldest first (answers of the other side and of Play the move are skipped). */
export function buildSkill(answers: NotationAnswer[], side: Color): SideSkill {
  const s = emptySkill(side);
  for (const a of answers) apply(s, a);
  return s;
}

/** The skill after one more answer; the one given is left as it is. */
export function withAnswer(s: SideSkill, a: NotationAnswer): SideSkill {
  const q = s.squares[a.target];
  if (!q || a.mode !== 'square' || a.side !== s.side) return s;
  const next: SideSkill = { ...s, squares: { ...s.squares, [a.target]: { ...q } } };
  apply(next, a);
  return next;
}

/**
 * How much each part adds to a square's weight (weight = 1 + speed x 3 + miss x 1 + unknown x 1 + stale x 1).
 * Chosen with the 10,000-pick runs in picker.test.ts (4 squares at twice his target, the other 60 at his target):
 * - speed 3: the slow squares came up 2.37 times as often as the others (the brief asks at least twice). With 2 it
 *   was 1.89, too little; with 4 it was 2.78, but the other squares came up less (the fewest 98 times in 10,000
 *   instead of 107), and a few slow squares would fill more of a session. Speed never adds more than
 *   3 x (CAP_X - 1) = 6, so no square can take over.
 * - miss 1: one fresh miss adds up to 4 (MISS_GAP_MAX), about as much as being twice as slow; it fades as he answers
 *   the square right again (below 1 after 5 right answers, skill.test.ts), so one slip of the finger is not punished for long.
 *   The re-ask (picker.ts) does the quick follow-up.
 * - unknown 1: a square with few answers gets up to +1 (1 / sqrt(n + 1)), fading as he answers it.
 * - stale 1: a square not asked in the last 64 answers of its side gains +1 for every further 64, at most +3. With a
 *   flat +1 one square waited 493 prompts in a run with 8 very slow squares; growing, the longest wait was 357.
 * The 1 in front keeps every square in play.
 */
export const WEIGHT = { speed: 3, miss: 1, unknown: 1, stale: 1 } as const;
/** A square's miss part is at most this. */
export const MISS_GAP_MAX = 4;
/** Misses are measured against his overall rate, but never against less than 5%: with almost no misses overall, one
 *  miss would otherwise count as a disaster. */
const MISS_FLOOR = 0.05;
/** A square not asked for this many answers of its side (one board's worth) starts to gain weight: +1 for each further
 *  64 answers, at most +3. */
export const STALE_FROM = 64;
export const STALE_STEP = 64;
export const STALE_MAX = 3;

export interface Need {
  /** max(0, average / target - 1): 1 for a square at twice his target. */
  speed: number;
  /** Recent miss rate above his overall rate, in units of his overall rate (at least 5%); 0 to MISS_GAP_MAX. */
  miss: number;
  /** 1 / sqrt(n + 1). */
  unknown: number;
  /** 0 to STALE_MAX: how long ago it was last asked. */
  stale: number;
  /** 1 + the parts times WEIGHT. */
  weight: number;
}

export function squareNeed(s: SideSkill, square: string): Need {
  const q = s.squares[square];
  const speed = q.avgMs != null && s.targetMs ? Math.min(CAP_X - 1, Math.max(0, q.avgMs / s.targetMs - 1)) : 0;
  const miss = q.n ? Math.min(MISS_GAP_MAX, Math.max(0, q.missRate - s.missRate) / Math.max(s.missRate, MISS_FLOOR)) : 0;
  const unknown = 1 / Math.sqrt(q.n + 1);
  const since = q.lastSeq < 0 ? Infinity : s.seq - q.lastSeq;
  const stale = Math.min(STALE_MAX, Math.max(0, (since - STALE_FROM) / STALE_STEP));
  const weight = 1 + WEIGHT.speed * speed + WEIGHT.miss * miss + WEIGHT.unknown * unknown + WEIGHT.stale * stale;
  return { speed, miss, unknown, stale, weight };
}

/** His weak spots only (slow, or missed lately): 0 for a square he knows well. Play the move leans on it. */
export function weakness(s: SideSkill, square: string): number {
  const n = squareNeed(s, square);
  return WEIGHT.speed * n.speed + WEIGHT.miss * n.miss;
}

/** Squares never asked on this side. */
export function unseenSquares(s: SideSkill): string[] {
  return ALL_SQUARES.filter((sq) => s.squares[sq].lastSeq < 0);
}

/** A side's level, to compare the two sides: his target there, times one plus three times his recent miss rate
 *  (the average of his squares' recent miss rates). Higher is weaker; null before a right answer. */
export function sideLevel(s: SideSkill): number | null {
  if (s.targetMs == null) return null;
  const seen = ALL_SQUARES.filter((sq) => s.squares[sq].n > 0);
  const missRate = seen.length ? seen.reduce((t, sq) => t + s.squares[sq].missRate, 0) / seen.length : 0;
  return s.targetMs * (1 + 3 * missRate);
}

/** Both: the share of prompts for Black. It follows the square of the levels, so a side 1.5 times slower gets about
 *  70% of the prompts, kept between 25% and 75% so neither side is left out. 50% while a level is missing. */
export function blackShare(white: number | null, black: number | null): number {
  if (white == null || black == null || white <= 0 || black <= 0) return 0.5;
  return Math.min(0.75, Math.max(0.25, black ** 2 / (white ** 2 + black ** 2)));
}
