// What to look at in the position in front of him, when he asks for help in a running game. Worked out by code from what the
// engine and the board prove (src/why/why.ts): which of his three questions finds the move, a step more when he asks again, and
// for later the move itself with its reason. The coach is given only the part that he may hear now.
import type Anthropic from '@anthropic-ai/sdk';
import type { Move } from 'chess.js';
import type { EngineLine } from '../../src/contracts/types';
import { DRILL_ACCEPT_WITHIN, ENGINE } from '../../src/contracts/config';
import { notationToWords, sanToWords } from '../../src/coach/protocol';
import { NAME } from '../../src/coach/brain/scene';
import { load, nullMoveFen, playUci, winningCaptures } from '../../src/core/board';
import { quietDetail, type QuietFact } from '../../src/core/quiet';
import { cachedLook, explainWhy, type Why } from '../../src/why/why';
import { uciLineToSan } from './check';
import { posKey } from './drawing';
import type { CoachEngine } from './nodeEngine';

export const WHAT_TO_LOOK_AT: Anthropic.Beta.BetaTool = {
  name: 'what_to_look_at',
  description: 'A hint for the player\'s next move in the game that is going on, worked out by the app: which of the three questions finds it, and the second time which piece it is about. The move is not in it. Call it when they want help with their move and the message has no hint yet.',
  input_schema: { type: 'object', properties: {}, additionalProperties: false },
};

export interface Lead {
  /** For the coach, about "the player" and "the bot": what he may hear the first time, and what is added when he asks again. */
  first: string;
  more: string;
  /** The same as the app says it, when the coach finds no words that may be said: first, again, and once he may hear the move. */
  own: [string, string, string];
  /** Squares these facts speak of (their threat): no secret. */
  names: string[];
  /** `why`: said to him. */
  move: { uci: string; san: string; why: string[]; line: string[]; others: string[] };
}

type Hint = Pick<Lead, 'first' | 'more'> & { own: [string, string]; names?: string[] };

const up = (s: string): string => s[0].toUpperCase() + s.slice(1);
/** The signs for check and checkmate are taken off: the reason says it in words. */
const inWords = (text: string): string => notationToWords(text.replace(/(?<=[a-h1-8QRBNO])[+#]/g, ''));

const LOOK_AT_ALL = 'going through every check, every take and every attack, one after the other';

/** In check: what can be done about it, and which of the three it is. */
function inCheck(m: Move, piece: string): Hint {
  const [more, own] = m.captured ? ['The piece that gives check can be taken.', 'That piece can be taken. By which of yours?']
    : m.piece === 'k' ? ['The king has to go. The question is where it is safe.', 'Your king has to go. Where is it safe?']
      : [`Something can come between: ${piece}.`, 'You can put something between. Which piece?'];
  return {
    first: 'The player is in check. Three things can help: taking the piece that gives check, putting something between, or going away with the king.', more,
    own: ['You are in check. Can you take that piece, put something between, or go away?', own],
  };
}

/** Something to win, or something to attack. */
function chance(kind: Why['proofs'][number]['kind'], m: Move, piece: string): Hint {
  if (kind === 'takeback') return {
    first: 'The bot has just taken something. First of all: what can the player do about that?', more: `${up(piece)} can do something about it.`,
    own: ['They have just taken something. What can you do about that?', `Look at your ${piece.slice(4)}. What can it do about that?`],
  };
  const [does, can] = /[+#]$/.test(m.san) ? ['a check', 'give a check'] : m.captured ? ['a take', 'take something']
    : kind === 'threatens' ? ['an attack', 'attack something'] : ['a quiet move that prepares something', 'prepare something'];
  return {
    first: `Chance?: there is something for the player here${kind === 'mate' ? ', and it can decide the game' : ''}. They find it by ${LOOK_AT_ALL}.`,
    more: `It is ${does}, and ${piece} does it.`,
    own: ['There is something here. Go through every check, every take and every attack.', `Look at your ${piece.slice(4)}. It can ${can}.`],
  };
}

/** What they want: the question first, then the threat itself. */
function threat(y: Why): Hint {
  const uci = y.proofs[0].moves[0];
  const said = inWords(y.lines[0].text.replace(/^.*?\bstops their /, '')).replace(/\.$/, '');
  const wants = said[0].toLowerCase() + said.slice(1);
  return {
    first: 'Threat?: the bot wants something, and the player has to see it before they look for a move of their own. The question that helps: what would the bot play if it were its turn again?',
    more: `What the bot wants: ${wants}.`,
    own: ['Look at their last move first. What would they play if it were their turn again?', `They want ${wants}. How do you stop that?`],
    names: [uci.slice(0, 2), uci.slice(2, 4)],
  };
}

/** Something of his that they can take next and come out ahead, too small for the engine to call it a threat; `stops`: the best move
 *  does something about it. */
interface Loose { piece: string; square: string; stops: boolean }
function looseIn(fen: string, m: Move): Loose | null {
  const pass = nullMoveFen(fen);
  const top = pass && winningCaptures(pass).sort((a, b) => b.gain - a.gain)[0];
  const square = top ? top.uci.slice(2, 4) : '';
  const victim = top && load(fen)?.get(square as never);
  if (!victim) return null;
  return { piece: `${NAME[victim.type]} on ${square}`, square, stops: !winningCaptures(m.after).some((t) => t.uci.slice(2, 4) === square) };
}
const guardIt = (x: Loose): Hint => ({
  first: 'Threat?: the bot can take something next and come out ahead. The player should see what it is before they look for a move of their own.',
  more: `What the bot can take: the ${x.piece}.`,
  own: ['Look at their last move first. What can they take next?', `They can take your ${x.piece}. What can you do about that?`],
  names: [x.square],
});

/** What a calm move does, said to him. */
const DOES: Record<QuietFact, string> = {
  castles: 'It brings your king to safety.', develops: 'It brings out a piece that still stood where it began.', worst: 'It gives the piece that did the least more to do.', space: 'It makes room for your pieces.',
};
function calmWhy(fen: string, m: Move, x: Loose | null): string[] {
  const does = quietDetail(fen, m.from + m.to + (m.promotion ?? ''))?.fact;
  const all = [...(x?.stops ? [`After it they can no longer win your ${x.piece}.`] : []), ...(does ? [DOES[does]] : [])];
  return all.length ? all : ['It is a calm move: there is no quick win here.'];
}

/** Nothing can be won at once: which piece could do more? */
function calm(fen: string, m: Move, piece: string): Hint {
  const d = quietDetail(fen, m.from + m.to + (m.promotion ?? '')), his = `your ${piece.slice(4)}`;
  const forward = [`It is ${piece}.`, `Look at ${his}. What changes when it goes forward?`];
  const [ask, own, more, again] = d?.fact === 'castles' ? ['is the player\'s king safe where it stands?', 'Is your king safe where it stands?', 'The player\'s king still stands in the middle.', 'Your king still stands in the middle. How do you get it out of there?']
    : d?.fact === 'develops' ? ['which of the player\'s pieces is not out yet?', 'Which of your pieces is not out yet?', `${up(piece)} still stands where it began.`, `${up(his)} still stands where it began. Where would it do more?`]
      : d?.fact === 'worst' ? ['which of the player\'s pieces does the least?', 'Which of your pieces does the least?', `It is ${piece}: it can go almost nowhere.`, `${up(his)} does the least. Where would it do more?`]
        : d?.fact === 'space' ? ['can the player\'s pawns make room for the pieces?', 'Can your pawns make room for your pieces?', ...forward]
          : m.captured ? ['is there a trade the player would like?', 'Is there a trade you would like?', `It is about ${piece}: it can trade something.`, `${up(his)} can trade something. Does that help you?`]
            : ['compare two calm moves: which piece would the player like to see on a better square?', 'Which of your pieces would you like to see on a better square?',
              ...(m.piece === 'p' ? forward : [`It is about ${piece}.`, `${up(his)} has a better place. Do you see it?`])];
  return { first: `Better?: there is no quick win here. What to look at: ${ask}`, more, own: [`There is no quick win here. ${own}`, again] };
}

/** He waits: three such looks at most, beside the one that is there already. */
const LOOK_MS = 700;

async function workOut(engine: CoachEngine, fen: string, lines: EngineLine[], prev?: { fen: string; uci: string }): Promise<Lead | null> {
  const c = load(fen), best = lines[0];
  const m = c && best && playUci(load(fen)!, best.uci);
  if (!c || !m) return null;
  const nodes = ENGINE.exploreNodes;
  const look = cachedLook((f, o) => engine.analyse(f, o.nodes, o.multipv, undefined, LOOK_MS), [{ fen, lines, o: { nodes, multipv: 2 } }]);
  const y = await explainWhy({ fen, prev, mine: true }, look, { nodes });
  if (!y) return null;
  const kind = y.proofs[0].kind, piece = `the ${NAME[m.piece]} on ${m.from}`;
  const loose = kind === 'quiet' ? looseIn(fen, m) : null;
  const hint: Hint = c.moves().length === 1
    ? { first: 'The player has only one legal move.', more: 'There is nothing to choose.', own: ['You have only one move here.', 'You have only one move here.'] }
    : c.inCheck() ? inCheck(m, piece)
      : kind === 'stops' ? threat(y)
        : kind === 'quiet' ? (loose ? guardIt(loose) : calm(fen, m, piece)) : chance(kind, m, piece);
  // a pawn move is written as its square: "h4 threatens ..."
  const why = kind === 'quiet' ? calmWhy(fen, m, loose)
    : y.lines.map((l) => inWords(l.text)).map((t) => (t.startsWith(`${m.san} `) ? up(sanToWords(m.san)) + t.slice(m.san.length) : t));
  return {
    ...hint, names: hint.names ?? [], own: [...hint.own, kind === 'quiet' ? `${notationToWords(`Play ${m.san}`)}. ${why[0]}` : why[0]],
    move: {
      uci: best.uci, san: m.san, why, line: uciLineToSan(fen, best.pv, 4),
      others: lines.slice(1).filter((l) => l.win >= best.win - DRILL_ACCEPT_WITHIN).map((l) => l.san),
    },
  };
}

const worked = new Map<string, Promise<Lead | null>>();
const KEPT = 60;

/** `lines`: the engine's look at this position; `prev`: the bot's last move. Null when the engine has nothing to say. */
export function leadIn(engine: CoachEngine, fen: string, lines: EngineLine[], prev?: { fen: string; uci: string }): Promise<Lead | null> {
  const key = posKey(fen);
  const old = worked.get(key);
  if (old) return old;
  const p = workOut(engine, fen, lines, prev);
  worked.set(key, p);
  const drop = () => { if (worked.get(key) === p) worked.delete(key); };
  p.then((x) => { if (!x) drop(); }, drop);   // what was not worked out is tried again the next time
  if (worked.size > KEPT) worked.delete(worked.keys().next().value!);
  return p;
}
