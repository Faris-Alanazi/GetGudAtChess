// A running game is stopped at his mistake, and he can take the move back. The better move is his to find, as in the rest of the
// game: until he has asked for it twice, or somebody has named it, the coach knows only what went wrong. It is not told the
// better move, its tools leave it out, and a sentence that names a move of his from the position before is stopped. The page
// counts the same way (`better` in src/coach/brain/lesson.ts).
import { writeMove } from '../../src/coach/brain/judge';
import type { LessonMoment } from '../../src/coach/brain/moments';
import { noMemory, talker } from '../../src/coach/brain/talk';
import { problemOnly } from '../../src/coach/lesson/board';
import { ABOUT_SAME } from '../../src/why/why';
import type { WhyStep } from '../../src/core/why';
import { isSquare, uciLineToSan } from './check';
import type { Scene } from './lessonFacts';
import { thingsIn } from './lessonGuard';
import { namedHere, type Secret } from './playSecret';
import { asksBetter } from './playWants';

export interface Stop {
  /** What may not be said yet; null: he may hear the better move. */
  secret: Secret | null;
  /** What the coach is told about it with this message. */
  note: string;
  /** What the app says itself when the coach finds no words that may be said. */
  own?: string;
}

/** The better move, and the ones that are about as good. */
const goodOnes = (m: LessonMoment): string[] => [m.best.uci, ...m.lines.filter((l) => l.uci !== m.best.uci && m.winBefore - l.win < ABOUT_SAME).map((l) => l.uci)];

/** The steps that say what goes wrong, without the better move. */
export function problemOf(m: LessonMoment): WhyStep[] {
  const told = problemOnly(m.why.steps);
  return told.length ? told : m.why.steps;
}

/** The better move with its line: for the coach, once it may be told. */
export function betterLine(m: LessonMoment): string {
  const [, ...same] = goodOnes(m).map((u) => writeMove(m.fenBefore, u));
  return `The better move: ${writeMove(m.fenBefore, m.best.uci)}. What follows: ${uciLineToSan(m.fenBefore, m.best.line, 7).join(' ')}.${same.length ? ` About as good: ${same.join(', ')}.` : ''}`;
}

/** Null where nothing is kept from him: in a saved game, and where the better move was the question itself. */
export function stopOf({ live, m, turn }: Pick<Scene, 'live' | 'm' | 'turn'>, words: string): Stop | null {
  if (!live || m.ask === 'move') return null;
  const mine = writeMove(m.fenBefore, m.uci);
  const own = talker(turn.style, noMemory());
  const at = { fen: m.fenBefore, him: m.color, ...(m.prev ? { last: { to: m.prev.uci.slice(2, 4), took: m.prev.san.includes('x') } } : {}) };
  const lines = (who: 'coach' | 'you') => turn.talk.filter((l) => l.who === who).map((l) => l.text);

  const now = asksBetter(words), before = lines('you').some(asksBetter);
  const found = namedHere(at, [words], []).includes(m.best.uci);
  const named = new Set(namedHere(at, [...lines('you'), words], lines('coach')));
  if ((now && before) || named.has(m.best.uci)) {
    const why = found ? 'They have found it themselves: tell them so.'
      : named.has(m.best.uci) ? 'It has been named already, so it is no secret.'
        : `They ask for it a second time, so they may hear it. Say the move and why, in one sentence, and that they can take ${mine} back and play it.`;
    const left = m.why.steps.filter((s) => !problemOf(m).includes(s)).map((s) => `(before the move) ${s.text}`);
    return { secret: null, note: `[The better move]\n${[why, betterLine(m), ...left].join('\n')}`, ...(now && !found ? { own: own.betterNow(writeMove(m.fenBefore, m.best.uci)) } : {}) };
  }

  // what went wrong may be told with every square in it
  const problem = [m.uci, ...m.refutation].flatMap((u) => [u.slice(0, 2), u.slice(2, 4)]);
  const known = new Set([...named, m.uci, ...problem, ...problemOf(m).flatMap((s) => thingsIn(s.text)).filter(isSquare)]);
  const ask = now ? '\nThey ask for it now, for the first time: send them back to look, with one thing to look out for, and say that you tell them when they ask once more.' : '';
  return {
    secret: { ...at, good: goodOnes(m), known },
    note: `[The better move]\nThe player can still take ${mine} back and look for a better move alone. You have not been told it, and your tools leave it out. Name no other move of theirs from the board before ${mine}, unless they have named it themselves: it could be the one, or a bad one.${ask}`,
    ...(now ? { own: own.seekFirst() } : {}),
  };
}
