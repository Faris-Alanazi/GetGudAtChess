// The one tool of the coach in a lesson: his words as a step the page can do. Nothing of it is believed as it comes. The step has
// to fit the question that is open, a move has to be possible on the board it belongs to, and it has to be in his own words:
// the coach may not answer for him.
import type { PieceSymbol } from 'chess.js';
import { load } from '../../src/core/board';
import { cannotPlay, readMove, type MoveBoard } from '../../src/coach/brain/hear/moves';
import { plain } from '../../src/coach/brain/hear/words';
import { sceneWords } from '../../src/coach/brain/lesson';
import { NAME } from '../../src/coach/brain/scene';
import { isStyle } from '../../src/coach/brain/talk';
import { notationToWords, type LessonMind, type LessonStep } from '../../src/coach/protocol';
import { playMove, takeSentences, type PlayedMove } from './check';
import type { ToolDef } from './claude';
import { boardFor, replyBoard, stepsFor, type Do, type Scene } from './lessonFacts';
import { guard, heardSoFar, repeats, thingsHeard, type Heard } from './lessonGuard';
import { plainLine } from './said';

const DOES: readonly Do[] = ['answer', 'which', 'hint', 'show', 'skip', 'next', 'test', 'more', 'repeat', 'wait', 'back', 'style', 'takeBack', 'keep'];
const MINDS: readonly LessonMind[] = ['win', 'fear', 'safe', 'fast', 'none', 'forgot', 'unseen', 'plan'];

export const LESSON_STEP: ToolDef = {
  name: 'lesson_step',
  description: 'Does in the lesson what the player means: it passes on their answer to the open question, or it does what one of their buttons does. The app checks a move itself and answers it; you never say whether it is right. Your turn ends with it.',
  input_schema: {
    type: 'object',
    properties: {
      do: {
        type: 'string', enum: [...DOES],
        description: 'answer: their answer to the open question. which: they named a move, but their words fit more than one; the app asks which. hint, show: they ask for a hint, or to be told or shown the answer. skip: they leave this question. next: they go on. test: "test me". more: another position like this one. repeat: say it again. wait: they want time to think. back: what you understood before was not what they meant. style: talk to them in another way. takeBack, keep: only in a game that is still going on: they want their move back, or they stay with it and play on.',
      },
      mind: {
        type: 'string', enum: [...MINDS],
        description: 'For "What did you have in mind?". win: they wanted to take, attack or win something. fear: they were worried about something the opponent could do. safe: they thought nothing could happen. fast: they played fast, or without thinking. none: no plan. forgot: they do not remember. unseen: they did not see something, or they say that they only looked at one thing and at nothing else. plan: a quiet plan, such as castling or bringing a piece out.',
      },
      move: { type: 'string', description: 'The move they named, written as in the list. With mind: only when they named their next move (win, plan) or the move they were worried about (fear).' },
      reply: { type: 'string', description: 'With mind: the opponent\'s answer they say they did not see, written as in the list.' },
      yes: { type: 'boolean', description: 'For a test: their answer to the question as it stands there.' },
      style: { type: 'string', enum: ['gentle', 'straight', 'roast'] },
      say: { type: 'string', description: 'At most one short sentence that shows you understood. Never whether they are right, nothing they have not named, no question. Leave it out when they named a move.' },
    },
    required: ['do'],
    additionalProperties: false,
  },
};

export type StepRead =
  /** A step for the page. */
  | { ok: true; step: LessonStep; say?: string }
  /** His words fit no single move: the coach asks, in words that give nothing away. */
  | { ok: true; ask: string }
  /** Not this way. `soft`: only a doubt. When the coach stays with it, it is right. */
  | { ok: false; why: string; soft?: boolean };

const no = (why: string, soft = false): StepRead => ({ ok: false, why, ...(soft ? { soft } : {}) });

// ---------- is the move in his words? ----------

const lastOf = (x: Scene, who: 'coach' | 'you'): string => x.turn.talk.filter((l) => l.who === who).at(-1)?.text ?? '';
const AGREES = /^(yes|yeah|yep|yup|exactly|correct|right|sure|ok|okay|that one|this one|that|thats it|thats right)\b/;

/** What he said now, then together with what he said before ("the pawn", after "Which one?"), then what he said yes to. */
function readings(x: Scene, words: string): string[] {
  const before = lastOf(x, 'you');
  return [words, ...(before && before !== words ? [`${before}, ${words}`] : []), ...(AGREES.test(plain(words)) ? [lastOf(x, 'coach')] : [])];
}

/** What he named of a move himself. clear: enough to know it by. some: a part of it. none: nothing. */
function traces(m: PlayedMove, words: string): 'clear' | 'some' | 'none' {
  const said = new Set(thingsHeard(words));
  const c = load(m.fenBefore)!;
  const all = c.moves({ verbose: true });
  const own = all.find((x) => x.from === m.from && x.to === m.to)!;
  const mover = said.has(NAME[own.piece]) || said.has(m.from);
  if (said.has(m.to)) {
    const others = all.filter((x) => x.to === m.to && x.from !== m.from);
    if (!others.length || (mover && !others.some((x) => said.has(NAME[x.piece]) || said.has(x.from)))) return 'clear';
    return 'some';
  }
  if (m.san.endsWith('#') && said.has('mate')) return all.filter((x) => x.san.endsWith('#')).length === 1 ? 'clear' : 'some';
  if (m.san.startsWith('O-O') && said.has('castle')) return 'some';
  const takes = ['take', 'win', 'lose', 'attack'].some((x) => said.has(x));
  const victim = !!own.captured && said.has(NAME[own.captured]);
  return (victim && (takes || mover)) || (mover && takes && !!own.captured) ? 'some' : 'none';
}

/** Null when he named this move; else why it is in doubt. */
function doubt(m: PlayedMove, b: MoveBoard, x: Scene, words: string): string | null {
  const sans = (us: readonly string[]) => us.map((u) => playMove(b.fen, u)?.san).filter(Boolean).join(', ');
  const trace = traces(m, words);
  let first: string | null = null;
  for (const t of readings(x, words)) {
    const r = readMove(t, b);
    if (r.moves.length === 1 && r.moves[0] === m.uci) return null;
    if (r.moves.length > 1 && r.moves.includes(m.uci)) first ??= `Their words also fit ${sans(r.moves.filter((u) => u !== m.uci))}. Use "which" when you are not sure that they mean ${m.san}.`;
    else if (r.what === 'piece' && !r.moves.length) first ??= `They only named a piece, not a move. Ask with one short question where it goes, without saying whether it is the right piece.`;
  }
  if (trace === 'clear') return null;
  if (first) return first;
  return trace === 'some' ? null : `Nothing in their words names ${m.san}. Do not answer for the player: say one short sentence, or use "which".`;
}

// ---------- the other steps ----------

/** He wants the answer: told, shown, or offered by the coach and taken. "I don't know" alone is not that. */
const WANTS_IT = /\b(tell|show|shown|say it|say already|spit|spill|answer|solution|give(s|n)? up|gave up|giving up|surrender|resign|explain|reveal|put it|play it|what (is|was|did) (it|he|they|the)|whats the|you know it|what should i|just say)\b/;
const wantsIt = (x: Scene, words: string): boolean => WANTS_IT.test(plain(words)) || (AGREES.test(plain(words)) && /\b(show|tell)\b/i.test(lastOf(x, 'coach')));

/** Everything that is no secret while the question is open. `more`: what the step itself names. */
export function heardIn(x: Scene, words: string, more: readonly string[] = []): Heard {
  const lines = (who: 'coach' | 'you') => x.turn.talk.filter((l) => l.who === who).map((l) => l.text);
  return heardSoFar(x.open ?? 'soon', x.turn.asked, [...lines('coach'), ...(x.live ? [x.m.san] : [sceneWords(x.m)]), x.turn.test?.question ?? '', ...more], [...lines('you'), words]);
}

const SAY_MAX = 160;
/** The few words that go with a step: one sentence, nothing in it that may not be said now, and no question of its own. */
function sayOf(raw: unknown, x: Scene, words: string, named: readonly string[]): { say?: string } {
  const text = typeof raw === 'string' ? takeSentences(plainLine(raw, SAY_MAX * 2), true).sentences[0] ?? '' : '';
  if (!text || text.length > SAY_MAX || text.endsWith('?')) return {};
  if (x.open !== null) {
    const h = heardIn(x, words, named);
    if (guard(text, h) || repeats(text, h)) return {};
  }
  return { say: notationToWords(text) };
}

/** His move goes back, or stays, only when he says so: "oh no" alone is neither. */
const WANTS: Record<'takeBack' | 'keep', RegExp> = {
  takeBack: /\b(back|undo|undone|redo|retry|revert|again|another|other|others|different|differently|else|give me|let me|change|replay)\b/,
  keep: /\b(keep|keeps|kept|stay|stays|staying|stand|stands|leave|play on|go on|go ahead|continue|carry on|anyway|anyways|stick|live with|next|still|whatever|fine|ok|okay)\b/,
};
const wantsThat = (d: 'takeBack' | 'keep', x: Scene, words: string): boolean =>
  WANTS[d].test(plain(words)) || (AGREES.test(plain(words)) && (d === 'keep' ? /\bkeep\b/i : /\bback\b/i).test(lastOf(x, 'coach')));

const written = (raw: unknown): string => (typeof raw === 'string' ? raw.trim().replace(/^(\d+\.)?\s*(\.\.\.|…)\s*/, '').replace(/\s*\(.*$/, '').replace(/[!?]+$/, '') : '');

function ask(x: Scene, words: string): StepRead {
  const b = boardFor(x);
  if (!b) return no('There is no move to name now. Say one short sentence.');
  let piece: PieceSymbol | undefined;
  for (const t of readings(x, words)) {
    const r = readMove(t, b);
    const moves = r.moves.filter((u) => !x.turn.tries?.includes(u));
    if (moves.length && moves.length <= 4) return { ok: true, step: { do: 'which', moves } };
    piece ??= r.piece;
  }
  return { ok: true, ask: piece ? `Where does the ${NAME[piece]} go?` : 'Which piece, and where does it go?' };
}

function answer(raw: Record<string, unknown>, x: Scene, words: string, insists: boolean): StepRead {
  const { m, open, turn } = x;
  const done = (step: LessonStep, ...named: string[]): StepRead => ({ ok: true, step, ...sayOf(raw.say, x, words, named) });

  if (open === 'test') return typeof raw.yes === 'boolean' ? done({ do: 'answer', yes: raw.yes }) : no('An answer to a test needs "yes": true or false, the answer to the question as it stands there.');

  if (open === 'mind') {
    const mind = MINDS.find((k) => k === raw.mind);
    if (!mind) return no(`An answer here needs "mind", one of: ${MINDS.join(', ')}.`);
    // the move beside it is a help, not the answer: what is not possible, or not in his words, is left out
    const beside = (v: unknown, b: MoveBoard | null): PlayedMove | undefined => {
      const p = b && written(v) ? playMove(b.fen, written(v)) : null;
      return p && !doubt(p, b!, x, words) ? p : undefined;
    };
    const move = beside(raw.move, boardFor(x, mind));
    const reply = beside(raw.reply, replyBoard(x));
    return done({ do: 'answer', mind, ...(move ? { uci: move.uci } : {}), ...(reply ? { reply: reply.uci } : {}) }, move?.san ?? '', reply?.san ?? '');
  }

  const b = boardFor(x);
  if (!b) return no('There is no question to answer now.');
  if (!written(raw.move)) return no('An answer here needs "move", written as in the list. If they named none, use another step or say one short sentence.');
  const p = playMove(b.fen, written(raw.move));
  const mine = (b.fen.split(' ')[1] === 'w' ? 'white' : 'black') === m.color;
  // it is in his words, and the board forbids it: he hears why
  const barred = !p && !insists ? cannotPlay(words, b) : null;
  if (barred) return { ok: true, ask: `${barred.why} Try another one.` };
  if (!p) return no(`${written(raw.move)} cannot be played on this board: it is ${mine ? 'the player\'s own' : 'the opponent\'s'} turn there. If the player named a move that is not possible, say so in one short sentence and name only what they named.`);
  if (open === 'find' && turn.tries?.includes(p.uci)) return no(`They have tried ${p.san} already. Tell them so in one short sentence.`);
  const d = insists ? null : doubt(p, b, x, words);
  return d ? no(d, true) : done({ do: 'answer', uci: p.uci }, p.san);
}

/** Why a step does not fit, when more than its name can be said about it. */
function misfit(d: Do, x: Scene): string {
  const list = stepsFor(x).join(', ');
  if (d === 'back') return 'There is nothing to take back. Read their words as an answer to the open question, or say one short sentence.';
  if (d === 'hint' && x.open === 'mind') return 'There is no hint for this question: it only asks what the player was thinking, and every answer is fine. Tell them that in one short sentence.';
  if (d === 'hint' && x.open === null) return 'The answer is out already. Explain it in your own words.';
  if ((d === 'test' || d === 'more') && x.open !== null) return 'That comes after the answer. Tell them so in one short sentence.';
  if (d === 'answer') return x.open === null ? 'No question is open. Talk to the player about what they said.' : 'No question is open yet. If they want to go on, use next.';
  return `The step "${d}" does not fit now. These do: ${list}.`;
}

/** Reads one call of the tool. `insists`: the coach has been told the doubt and stays with its reading. */
export function readStep(input: unknown, x: Scene, words: string, insists = false): StepRead {
  const raw = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  let d = DOES.find((k) => k === raw.do);
  if (!d) return no(`"do" has to be one of: ${stepsFor(x).join(', ')}.`);
  const fits = stepsFor(x);
  // to go on means to leave the question while one is open, and to go to the next thing when none is
  if (!fits.includes(d) && (d === 'next' || d === 'skip')) d = d === 'next' ? 'skip' : 'next';
  if (!fits.includes(d)) return no(misfit(d, x));
  if (d === 'answer') return answer(raw, x, words, insists);
  if (d === 'which') return ask(x, words);
  if (d === 'style') return isStyle(raw.style) ? { ok: true, step: { do: 'style', style: raw.style }, ...sayOf(raw.say, x, words, []) } : no('"style" has to be gentle, straight or roast.');
  if (d === 'show' && x.open !== null && !insists && !wantsIt(x, words)) {
    return no(`They did not ask for the answer.${x.open === 'find' ? ' When they only say that they do not know, use hint, or ask whether you should show it.' : ''}`, true);
  }
  if ((d === 'takeBack' || d === 'keep') && !insists && !wantsThat(d, x, words)) {
    return no(`They did not say that they want to ${d === 'keep' ? 'keep the move' : 'take the move back'}. That is theirs to decide: answer what they said.`, true);
  }
  return { ok: true, step: { do: d }, ...sayOf(raw.say, x, words, []) };
}
