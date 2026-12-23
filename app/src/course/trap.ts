// The traps of an opening, as something to play. "Yours": he watches it once, then plays his side from memory, the way
// he will at the board. "Theirs": the moves run up to his own mistake, and he finds what the other side plays now.
import type { WorldAnswer } from '../contracts/explorer';
import { nodesOf, playOut } from './walk';
import { START_FEN, asksOf, type LinePly } from './trainer';
import { treeOf } from './tree';
import type { CourseTrap, OpeningDef } from './types';
import { bare } from './world';

/** Its progress is saved like a line's (collection course_progress), under this id. */
export const trapId = (t: CourseTrap): string => `trap-${t.id}`;
export const trapSans = (t: CourseTrap): string[] => t.moves.map((m) => m.san);

/** How many moves stand on the board at first: the opening's own first moves, as far as the trap follows them. */
export function trapFrom(t: CourseTrap, o: OpeningDef): number {
  let i = 0;
  while (i < o.reached.length && t.moves[i]?.san === o.reached[i]) i++;
  return i;
}

/** The moves he must find (0 for the first): all of his in his own trap; in theirs, their answer to his mistake. */
export const trapAsks = (t: CourseTrap, plies: LinePly[], from: number): number[] => (t.whose === 'yours' ? asksOf(plies, from) : [t.mistake]);

/** Do these words name the move itself ("play ...c5", "4...Nc6"), and not only the square ("the pawn on c5")? */
const names = (text: string, san: string) => new RegExp(`(\\.|\\bplay )${bare(san)}(?![\\w-])`, 'i').test(text);

/** In their trap: what the course plays where he went wrong. Null when the course does not know that position, or the trap's own words name the move already. */
export function insteadOf(t: CourseTrap, o: OpeningDef): { ply: number; san: string; idea: string } | null {
  if (t.whose !== 'theirs') return null;
  const steps = playOut(trapSans(t).slice(0, t.mistake - 1));
  const course = nodesOf(treeOf(o), steps)[t.mistake - 1]?.children[0];
  return course && course.san !== t.moves[t.mistake - 1].san && !names(t.text, course.san) ? { ply: t.mistake, san: course.san, idea: course.idea } : null;
}

/** The position before the mistake (the course's check tool stores its worldwide numbers too). */
export const mistakeFen = (t: CourseTrap): string => playOut(trapSans(t).slice(0, t.mistake - 1)).at(-1)?.fen ?? START_FEN;

/** How many of 100 players make the mistake in that position. Null when its numbers are not known, when it is too rare to be listed, or when fewer than 100 games got there. */
export function mistakeOf100(t: CourseTrap, a: WorldAnswer | null): number | null {
  const made = a?.moves.find((m) => bare(m.san) === bare(t.moves[t.mistake - 1].san));
  return made && a && a.games >= 100 ? (100 * made.games) / a.games : null;
}
