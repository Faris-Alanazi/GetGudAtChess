// The words and numbers of the Train page and of Puzzle rush: why a kind of practice has nothing to ask yet, his level, his
// bests and his last rushes. Pure, so it is tested without a browser.
import { RUSH_MODE_NAME, bestFor, reachedRating } from '../../rush/run';
import type { RushMode, RushRun } from '../../rush/types';
import type { Level, Part, Trainer, TrainerMode } from '../../trainer/types';

const ten = (n: number) => Math.round(n / 10) * 10;
/** A puzzle rating as he reads it: "1,250". Never more exact than it is. */
export const ratingText = (n: number): string => ten(n).toLocaleString('en-US');

/** The way out of a session: back to the page it was chosen on. */
export const homeWords = (mode: TrainerMode): string => (mode === 'rush' ? 'Back to Puzzle rush' : 'Back to Train');

// ----- one kind of practice -----

const NONE_READY = 'Nothing is ready now';
/** Why a kind of practice has nothing to ask yet; '' when it has. */
export function whyNot(kind: Part | 'rush', r: Trainer['ready']): string {
  // board vision works on every analysed game: without it there is none yet
  const notAnalysed = 'Your games are not analysed yet';
  if (kind === 'puzzles' || kind === 'rush') return r.puzzles > 0 ? '' : 'The puzzles are not on this computer yet';
  if (kind === 'look') return r.look ? '' : notAnalysed;
  const [ready, waiting] = kind === 'mistakes' ? [r.mistakes, r.mistakesWaiting] : [r.safe, r.safeWaiting];
  if (ready > 0) return '';
  if (waiting > 0) return `The engine is still checking ${waiting.toLocaleString('en-US')} position${waiting === 1 ? '' : 's'}`;
  return r.look ? NONE_READY : notAnalysed;
}

/** Why a session has nothing to ask; '' when there is no more to say than that. */
export function nothingWords(mode: TrainerMode, r: Trainer['ready']): string {
  const why = mode === 'today' || mode === 'aim' ? '' : whyNot(mode, r);
  return why && why !== NONE_READY ? `${why}.` : '';
}

// ----- his level -----

/** Answers his level needs before it is worth saying. */
const LEVEL_FROM = 20;
/** His level in words; `missing`: how many answers it still needs before it is shown. */
export function levelWords(l: Level): { rating: string; give: string; missing: number } {
  return { rating: ratingText(l.rating), give: `give or take ${Math.max(10, ten(l.sd))}`, missing: Math.max(0, LEVEL_FROM - l.n) };
}

// ----- Puzzle rush -----

/** Runs from before the new rules are left out everywhere: they began at the easiest puzzles, so their scores are another race. */
const counted = (r: RushRun): boolean => r.start !== undefined;

/** His best on one clock. */
export const bestWords = (runs: RushRun[], clock: RushMode): string =>
  (runs.some((r) => r.mode === clock && counted(r)) ? `Best ${bestFor(runs, clock)}` : 'No best yet');

const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/** The last five runs. The score says how he did that day; how hard the puzzles got says whether he is getting better. */
export function rushRows(runs: RushRun[], now: number): { id: string; when: string; clock: string; score: number; got: string }[] {
  return runs.filter(counted).slice(0, 5).map((r) => {
    const days = Math.round((midnight(now) - midnight(r.at)) / 86_400_000);
    return {
      id: r.id, clock: RUSH_MODE_NAME[r.mode], score: r.score, got: ratingText(reachedRating(r)!),
      when: days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    };
  });
}
