// The jokes of "Roast me". Each one is tied to what really happened: the piece, the square, the seconds, how often. They
// are about the move, never about him, and one that needs a fact the board does not show is left out.
import type { LessonMoment } from './moments';
import { castOf, mateMoves, type Cast } from './scene';

type Line = (c: Cast & { n?: number }) => string | null;
const need = (x: string | number | undefined, f: () => string): string | null => (x === undefined ? null : f());
/** A joke about a piece with nowhere to go is not for a pawn. */
const big = (x: string | undefined): string | undefined => (x === 'pawn' ? undefined : x);

const ABOUT: Record<string, Line[]> = {
  moved_into_capture: [
    (c) => `You put your ${c.mover} on ${c.to} like a gift. No card, no wrapping.`,
    (c) => need(c.taker, () => `Their ${c.taker} was looking right at ${c.to}. Out of 64 squares, you picked that one.`),
    (c) => `Your ${c.mover} went for a walk to ${c.to}. It isn't coming back.`,
    (c) => `You didn't move your ${c.mover}. You donated it.`,
    (c) => need(c.taker, () => `Their ${c.taker} didn't even have to think. It just said thank you.`),
    (c) => `That ${c.mover} had plans for tonight.`,
  ],
  left_unprotected: [
    (c) => need(c.victim, () => `Your ${c.mover} had one job: guard the ${c.victim}. It quit.`),
    (c) => need(c.victim, () => `You sent the bodyguard away, and then something happened to the ${c.victim}. Who could have known.`),
    (c) => need(c.square, () => `Somewhere on ${c.square} a ${c.victim} is asking where everybody went.`),
  ],
  blocked_protector: [
    (c) => `You parked your ${c.mover} right in front of your own guard.`,
    (c) => `Your own ${c.mover} got in the way of your own defence. They hardly needed a plan.`,
  ],
  opened_line: [
    (c) => need(c.taker, () => `You opened the door, held it, and said "after you" to their ${c.taker}.`),
    (c) => `Your ${c.mover} was the wall. You moved the wall.`,
  ],
  ignored_threat: [
    (c) => need(c.taker && c.victim, () => `Their ${c.taker} was staring at your ${c.victim} the whole time. You looked the other way.`),
    (c) => need(c.victim, () => `Your ${c.victim} was calling for help. You let it ring.`),
    () => 'They showed you exactly what they wanted. You said: sure, go ahead.',
    () => 'That threat wasn\'t hidden. It had a sign on it.',
  ],
  fork: [
    (c) => need(c.taker, () => `One ${c.taker}, two of your pieces, and you set the table for it.`),
    (c) => need(c.taker, () => `Their ${c.taker} got two for the price of one. You run a generous shop.`),
  ],
  check_then_take: [
    () => 'First a check, then the shopping. And you were paying.',
    () => 'You ran to save the king, and they emptied the house.',
  ],
  removed_protector: [
    () => 'First the guard, then the treasure. That\'s how every bank robbery goes.',
    (c) => need(c.victim, () => `Your ${c.victim} had a guard. Had.`),
  ],
  pawn_gets_through: [
    () => 'You watched a pawn walk all the way home and put on a crown.',
    () => 'That pawn crossed the whole board, and nobody asked it for a ticket.',
  ],
  trapped: [
    (c) => need(big(c.victim), () => `Your ${c.victim} checked in and couldn't check out.`),
    (c) => need(big(c.victim), () => `Lovely square for your ${c.victim}. Shame about the exits.`),
    (c) => need(c.victim, () => `They went for your ${c.victim}. It looked around for help. You were busy.`),
  ],
  other: [
    () => 'It looked fine. That\'s how they get you.',
    () => 'You didn\'t see it coming. It was waving at you from a few moves away.',
  ],
  mate1: [
    (c) => `You didn't only move your ${c.mover}. You even gave them mate in one!`,
    () => 'Mate in one. They said thank you and went home early.',
    () => 'There is a lot to look at before a move. Checkmate should be near the top of the list.',
  ],
  mate: [
    () => 'You invited them to your king, and they brought friends.',
    () => 'Your king would like a word with you.',
  ],
  missed_mate1: [
    () => 'Checkmate in one was on the board. You said no, thank you.',
    () => 'You could have gone home right there. You stayed for the suffering.',
  ],
  missed_mate: [
    (c) => need(c.n, () => `You had them. ${c.n} moves and it's over. You let them keep playing.`),
    (c) => `A forced checkmate, and you played ${c.san}. That's leaving the cinema before the ending.`,
  ],
  free_piece: [
    (c) => need(c.prize, () => `A free ${c.prize} on ${c.prizeAt}. Free! And you played ${c.san}.`),
    (c) => need(c.prize, () => `They left a ${c.prize} on the street. You walked around it.`),
    (c) => need(c.prize, () => `That ${c.prize} was a present. It even had your name on it.`),
  ],
  trade: [
    () => 'There was money on the table. You admired the table.',
    () => 'One more take and you were ahead. You stopped counting too early.',
  ],
  win_fork: [
    () => 'There was a fork on the table, and you ate with your hands.',
    () => 'Two targets, one move. You picked none of the three.',
  ],
  win_check: [() => 'You had a check that wins something. You kept it a secret.'],
  win_attack: [() => 'One of their pieces had nowhere to run. You gave it a break.'],
  win_later: [() => 'The win was hiding a few moves deep. It was hiding well, I\'ll give you that.'],
  same_take: [
    () => 'Right idea, wrong hand.',
    () => 'You took the right thing with the wrong piece. So close to a compliment.',
  ],
  quiet: [
    () => 'Nothing blew up. The position just sighed a little.',
    () => 'Not a blunder. More like a wrong turn.',
  ],
};

/** Which jokes fit this moment. */
export function roastKey(m: LessonMoment): string {
  const w = m.why;
  if (w.kind === 'allows_mate') return mateMoves(m.fenAfter, m.refutation) === 1 ? 'mate1' : 'mate';
  if (w.kind === 'missed_mate') return mateMoves(m.fenBefore, m.best.line) === 1 ? 'missed_mate1' : 'missed_mate';
  if (w.kind === 'loses_material') return w.mechanism ?? 'other';
  if (w.kind === 'missed_win') {
    const how = w.how ?? 'later';
    return how === 'free_piece' ? 'free_piece' : how === 'worth_more' || how === 'trade' ? 'trade' : how === 'fork' ? 'win_fork'
      : how === 'check_then_take' ? 'win_check' : how === 'attack' ? 'win_attack' : 'win_later';
  }
  return w.sameCapture ? 'same_take' : 'quiet';
}

/** The jokes that fit, with their facts filled in. */
export function roastsFor(m: LessonMoment): string[] {
  const n = m.why.kind === 'missed_mate' ? mateMoves(m.fenBefore, m.best.line) : undefined;
  const c = { ...castOf(m), ...(n !== undefined ? { n } : {}) };
  return (ABOUT[roastKey(m)] ?? []).map((f) => f(c)).filter((s): s is string => s !== null);
}

/** Every key, for the tests: a mistake the coach can name always has a joke. */
export const ROAST_KEYS = Object.keys(ABOUT);
