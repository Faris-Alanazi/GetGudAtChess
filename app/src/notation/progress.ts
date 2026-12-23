// Is he improving? Per side, from his Find-the-square answers (skill.ts): the squares still slow and how many there were
// a week ago, the squares mastered, how even he is (his slowest 10% of squares against his fastest 10%), and the pairs
// of squares he mixes up. Pure: Progress.tsx shows it.
import type { Color } from '../contracts/types';
import { buildSkill, type SideSkill } from './skill';
import { ALL_SQUARES } from './squares';
import { outcomeOf } from './timing';
import type { NotationAnswer } from './types';

/**
 * "Slow": at least 25% slower than his target. The target is the median of his own square averages, so "slower than
 * the target" alone would always be about half the board, even once his squares are all alike; the 25% margin also
 * keeps the ordinary ups and downs of a recent average (about 10 to 15%) from counting as slow.
 */
export const SLOW_X = 1.25;
/** Mastered: not slow, at most 5% misses lately, and at least 5 answers. */
export const MASTERED_MISS = 0.05;
export const MASTERED_N = 5;
export const WEEK_MS = 7 * 24 * 3600_000;

const sideName = (side: Color) => (side === 'white' ? "White's view" : "Black's view");

/** Squares at least 25% slower than his target (squares with a right answer only). */
export function slowSquares(s: SideSkill): string[] {
  const t = s.targetMs;
  if (t == null) return [];
  return ALL_SQUARES.filter((sq) => { const a = s.squares[sq].avgMs; return a != null && a > SLOW_X * t; });
}

export function masteredSquares(s: SideSkill): string[] {
  const t = s.targetMs;
  if (t == null) return [];
  return ALL_SQUARES.filter((sq) => {
    const q = s.squares[sq];
    return q.avgMs != null && q.avgMs <= SLOW_X * t && q.missRate <= MASTERED_MISS && q.n >= MASTERED_N;
  });
}

/** His slowest 10% of squares against his fastest 10% (the averages of each group); null before 10 squares have an
 *  average. The goal is to bring the two together. */
export function evenness(s: SideSkill): { slowMs: number; fastMs: number } | null {
  const avgs = ALL_SQUARES.flatMap((sq) => { const a = s.squares[sq].avgMs; return a == null ? [] : [a]; }).sort((a, b) => a - b);
  if (avgs.length < 10) return null;
  const k = Math.max(1, Math.round(avgs.length / 10));
  const mean = (xs: number[]) => Math.round(xs.reduce((t, x) => t + x, 0) / xs.length);
  return { slowMs: mean(avgs.slice(-k)), fastMs: mean(avgs.slice(0, k)) };
}

export interface SideProgress {
  side: Color;
  skill: SideSkill;
  slow: string[];
  /** Squares slow a week ago; null without answers from before then. */
  slowWeekAgo: number | null;
  mastered: string[];
  evenness: { slowMs: number; fastMs: number } | null;
  /** Squares asked at least once. */
  tried: number;
  /** One plain line: "Black's view: 9 squares still slow, down from 14 last week." */
  line: string;
}

const squares = (k: number) => `${k} square${k === 1 ? '' : 's'}`;

/** A side's progress from his answers. `now`: the time it is (a week ago is counted from it). */
export function sideProgress(answers: NotationAnswer[], side: Color, now: number): SideProgress {
  return progressOf(buildSkill(answers, side), buildSkill(answers.filter((a) => a.at < now - WEEK_MS), side));
}

/** A side's progress from his skill now and his skill a week ago (null: nothing from before then). */
export function progressOf(skill: SideSkill, weekAgo: SideSkill | null): SideProgress {
  const side = skill.side;
  const slow = slowSquares(skill);
  const slowWeekAgo = weekAgo?.targetMs == null ? null : slowSquares(weekAgo).length;
  const tried = ALL_SQUARES.filter((sq) => skill.squares[sq].lastSeq >= 0).length;
  let line: string;
  if (!tried) line = `${sideName(side)}: not trained yet.`;
  else if (tried < 64) line = `${sideName(side)}: ${tried} of 64 squares tried so far.`;
  else {
    const still = slow.length ? `${squares(slow.length)} still slow` : 'no square is slow now';
    const then = slowWeekAgo == null ? ''
      : slowWeekAgo === slow.length ? ', the same as last week'
      : `, ${slowWeekAgo > slow.length ? 'down' : 'up'} from ${slowWeekAgo} last week`;
    line = `${sideName(side)}: ${still}${then}.`;
  }
  return { side, skill, slow, slowWeekAgo, mastered: masteredSquares(skill), evenness: evenness(skill), tried, line };
}

export interface Mixup { asked: string; picked: string; times: number }

/** The squares he mixes up on this side, most often first: the square asked and the one he clicked instead. */
export function mixups(answers: NotationAnswer[], side: Color, count = 3): Mixup[] {
  const by = new Map<string, Mixup>();
  for (const a of answers) {
    if (a.mode !== 'square' || a.side !== side || !a.picked || outcomeOf(a) !== 'miss') continue;
    const k = `${a.target}>${a.picked}`;
    const m = by.get(k) ?? { asked: a.target, picked: a.picked, times: 0 };
    m.times++;
    by.set(k, m);
  }
  return [...by.values()].sort((a, b) => b.times - a.times).slice(0, count);
}
