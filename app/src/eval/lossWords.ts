// The words for why a game was lost (eval/losses.ts finds the reason). One wording for the Progress page, the game
// report, the games list and the coach's player file, so the same game never gets two explanations.
import type { DecidedBy } from './lossReport';
import { LOSS, type LossHow, type LossMoment, type LossReason } from './losses';

export const LOSS_NAME: Record<LossHow, string> = {
  slip: 'You were winning and it got away',
  blow: 'One big mistake',
  slide: 'Many small mistakes',
  time: 'Only the clock',
};
/** The quiet tag of a lost game in the games list. */
export const LOSS_TAG: Record<LossHow, string> = {
  slip: 'Was winning', blow: 'One big mistake', slide: 'Small mistakes', time: 'Out of time',
};
/** What puts a game in this group, in one sentence. */
export const LOSS_HELP: Record<LossHow, string> = {
  slip: 'You were clearly winning (75% or more for two of your turns in a row) and still lost.',
  blow: 'You were never clearly winning, but still in the game, until one move cost 20 points of winning chance or more.',
  slide: 'No one move decided it. Your winning chance went down step by step.',
  time: 'Your time ran out while your position was still fine.',
};

/** The kind of move that decided a game, and what the words mean. */
export const KIND_NAME: Record<DecidedBy, string> = { safe: 'Not safe', chance: 'Missed chance', threat: 'Their threat', better: 'Weaker move' };
export const KIND_HELP: Record<DecidedBy, string> = {
  safe: 'Not safe: your own move let them take something or mate you.',
  chance: 'Missed chance: you could have won something and did not see it.',
  threat: 'Their threat: they were already attacking something and you did not stop it.',
  better: 'Weaker move: nothing was won or lost at once, another move was just better.',
};

const pct = (v: number) => `${Math.round(v)}%`;
/** Below this the costliest move is not worth naming: the game leaked away. */
const NAMED = 3;
const named = (m: LossMoment | null): m is LossMoment => !!m && m.from - m.to >= NAMED;
const told = (why: LossReason): LossMoment | null => why.decider ?? why.move;
const lower = (m: LossMoment) => `move ${m.moveNumber}, ${m.san}`;
const upper = (m: LossMoment) => `Move ${m.moveNumber}, ${m.san}`;
const change = (m: LossMoment) => `from ${pct(m.from)} to ${pct(m.to)}`;

/** He resigned or left, and no move is to blame for it: nothing had got away yet. */
const quit = (why: LossReason): boolean => (why.gaveUp || why.left) && !named(told(why));
export const gaveUpLine = (why: LossReason): string => `You ${why.left ? 'left the game' : 'gave up'} with a winning chance of ${pct(why.end)}`;

/** The quiet tag of one lost game in the games list. */
export const lossTag = (why: LossReason): string => (quit(why) ? (why.left ? 'Left the game' : 'Gave up') : LOSS_TAG[why.how]);

/** One game in a list, under the name of its reason: the move and what it cost. */
export function lossLine(why: LossReason): string {
  if (why.how === 'time') return `Out of time with a winning chance of ${pct(why.end)}`;
  if (quit(why)) return gaveUpLine(why);
  const m = told(why);
  if (!named(m)) return 'It got away in small steps';
  return `${upper(m)}: ${change(m)}`;
}

/** The one move the words of this file name for a lost game; null when no move is to blame (the clock, he gave up, small steps). */
export function lossMove(why: LossReason): LossMoment | null {
  const m = told(why);
  return named(m) ? m : null;
}

/** Where a link about this game goes: the move the line names, or the end of the game (`last`: its last ply). */
export function lossPly(why: LossReason, last: number): number {
  return quit(why) ? last : told(why)?.ply ?? last;
}

export interface LossStory { head: string; text: string }
/**
 * For a lost game's report: the reason as its headline, then the move that decided it and what it cost. Nothing here
 * says "the biggest" or "the most": an earlier mistake that they gave back may have cost more.
 */
export function lossStory(why: LossReason): LossStory {
  if (quit(why)) {
    const head = why.how === 'slip' ? `You were winning and ${why.left ? 'left the game' : 'gave up'}` : `You ${why.left ? 'left' : 'gave up'} a game that was not lost`;
    return { head, text: `Your winning chance was still ${pct(why.end)}.` };
  }
  const text = storyText(why, told(why));
  return { head: LOSS_NAME[why.how], text: why.gaveUp || why.left ? `${text} ${gaveUpLine(why)}: this game was not lost yet.` : text };
}
function storyText(why: LossReason, m: LossMoment | null): string {
  if (why.how === 'time') return `Your time ran out with a winning chance of ${pct(why.end)}.`;
  if (!named(m)) return 'It got away in small steps, not in one bad move.';
  if (why.how !== 'slide') return `${upper(m)}: your winning chance went ${change(m)}.`;
  const took = `took you ${change(m)}`;
  // already behind, and then one move lost the rest: "no one move" would sound wrong
  if (m.from < LOSS.alive && m.from - m.to >= LOSS.big) return `You fell behind step by step. Then ${lower(m)}, ${took}.`;
  return `No one move decided it: it went down step by step. ${upper(m)}, ${took}.`;
}
