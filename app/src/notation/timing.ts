// Times, the three outcomes of an answer, and the small live numbers of a session.
import type { NotationAnswer } from './types';

/** A prompt left this long without an answer is a time-out (he walked away, or could not find it). */
export const MAX_MS = 60_000;
/** The live average looks at this many answers. */
export const LIVE_WINDOW = 20;

/** From the prompt to the answer, in whole milliseconds. */
export function answerMs(promptAt: number, answeredAt: number): number {
  return Math.min(MAX_MS, Math.max(0, Math.round(answeredAt - promptAt)));
}

/** Right, a miss (a wrong click: he does not know the square) or a time-out (no answer in time). The three are kept
 *  apart everywhere: a miss is not counted as a slow answer, and a time-out is neither. Answers saved before time-outs
 *  existed were cut at MAX_MS, so an answer at MAX_MS is a time-out too. */
export type Outcome = 'right' | 'miss' | 'timeout';

export function outcomeOf(a: NotationAnswer): Outcome {
  if (a.timeout || a.ms >= MAX_MS) return 'timeout';
  return a.ok ? 'right' : 'miss';
}

/** The average time of the right answers among the last 20; the misses, the time-outs, and the current run of right
 *  answers. */
export function liveStats(answers: NotationAnswer[]): { avgMs: number | null; misses: number; timeouts: number; streak: number; n: number } {
  const right = answers.slice(-LIVE_WINDOW).filter((a) => outcomeOf(a) === 'right');
  let streak = 0;
  for (let i = answers.length - 1; i >= 0 && outcomeOf(answers[i]) === 'right'; i--) streak++;
  return {
    avgMs: right.length ? Math.round(right.reduce((s, a) => s + a.ms, 0) / right.length) : null,
    misses: answers.filter((a) => outcomeOf(a) === 'miss').length,
    timeouts: answers.filter((a) => outcomeOf(a) === 'timeout').length,
    streak,
    n: answers.length,
  };
}

/** "1.4 s". */
export function seconds(ms: number | null): string {
  return ms == null ? '-' : `${(ms / 1000).toFixed(1)} s`;
}
