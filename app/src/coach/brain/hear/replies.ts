// What the coach can tell without any AI when he is asked something: facts from the board and from the game, the same words in
// every style. Nothing here gives away what he is still looking for: respond.ts asks for these only when they may be told.
import type { PieceSymbol, Square } from 'chess.js';
import type { Color, GameRecord, MoveRecord, Result, Termination } from '../../../contracts/types';
import { load, playUci } from '../../../core/board';
import type { Side } from '../../../core/line';
import { moveWords } from '../../../core/quietWords';
import { ABOUT_SAME, after, gainWords, winsBack, type Look, type PlayedMove } from '../../../why/why';
import { answerOf, askBoard, writeMove } from '../judge';
import { hiddenIn, momentNow, testNow, type Lesson, type LessonWords } from '../lesson';
import type { LessonMoment } from '../moments';
import { chanceWords, clockWords, NAME, seconds, standing } from '../scene';
import { WORDS } from './glossary';
import type { Heard } from './types';

type Asked = Extract<Heard, { kind: 'ask' }>;

/** What the page knows about the game on the board. */
export interface Facts {
  opening?: string;
  /** Their rating and his in this game. */
  theirs?: number;
  mine?: number;
  result?: Result;
  termination?: Termination;
  /** What was played after his move: their answer, then his next one. `loss`: what the move cost the one who played it. */
  then?: { fen: string; uci: string; loss?: number }[];
}

/** The facts of the game a moment comes from. */
export function factsOf(game: GameRecord | undefined, moves: readonly MoveRecord[] | undefined, m: LessonMoment | undefined): Facts {
  const then = m && moves ? [1, 2].flatMap((k) => { const x = moves.find((y) => y.ply === m.ply + k); return x ? [{ fen: x.fenBefore, uci: x.uci, loss: x.loss }] : []; }) : undefined;
  return {
    ...(game?.openingName ? { opening: game.openingName } : {}), ...(game?.opponentRating ? { theirs: game.opponentRating } : {}), ...(game?.playerRating ? { mine: game.playerRating } : {}),
    ...(game ? { result: game.result, termination: game.termination } : {}), ...(then ? { then } : {}),
  };
}

const low = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const listed = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

const WON: Partial<Record<Termination, string>> = { checkmate: 'You won this game by checkmate.', resignation: 'You won this game. They resigned.', timeout: 'You won this game on time.', abandoned: 'You won this game. They left it.' };
const LOST: Partial<Record<Termination, string>> = { checkmate: 'You lost this game by checkmate.', resignation: 'You resigned this game.', timeout: 'You lost this game on time.', abandoned: 'You lost this game, because you left it.' };
const DRAWN: Partial<Record<Termination, string>> = {
  stalemate: 'A draw: the side to move had no move left.', repetition: 'A draw: the same position came up three times.', insufficient: 'A draw: nobody had enough pieces left for a checkmate.', agreement: 'You both agreed on a draw.',
};
const endWords = (r: Result, t: Termination | undefined): string =>
  (r === 'win' ? WON[t!] ?? 'You won this game.' : r === 'loss' ? LOST[t!] ?? 'You lost this game.' : DRAWN[t!] ?? 'This game was a draw.');

/** Who looks at a square, for both sides: "Your knight on d5. Their queen on d1 attacks it. Your queen on d8 guards it." */
export function guardsWords(fen: string, square: string, me: Color): string | null {
  const c = load(fen);
  if (!c) return null;
  const mine = me === 'white' ? 'w' as const : 'b' as const;
  const theirs = mine === 'w' ? 'b' as const : 'w' as const;
  const by = (side: 'w' | 'b'): string[] => c.attackers(square as Square, side).map((s) => `${side === mine ? 'your' : 'their'} ${NAME[c.get(s)!.type]} on ${s}`);
  const verb = (xs: string[], one: string): string => `${capital(listed(xs))} ${xs.length > 1 ? one : `${one}s`} it.`;
  const p = c.get(square as Square);
  if (!p) {
    const you = by(mine), they = by(theirs);
    return `Nothing stands on ${square}. ${you.length ? verb(you, 'cover') : 'None of your pieces covers it.'} ${they.length ? verb(they, 'cover') : 'None of theirs does.'}`;
  }
  const attack = by(p.color === mine ? theirs : mine), guard = by(p.color);
  const king = p.type === 'k';
  return `${p.color === mine ? 'Your' : 'Their'} ${NAME[p.type]} on ${square}. ${attack.length ? verb(attack, 'attack') : 'Nothing attacks it.'}${king ? '' : ` ${guard.length ? verb(guard, 'guard') : 'Nothing guards it.'}`}`;
}

/** What only comes out with the answer. */
const LATER: ReadonlySet<Asked['about']> = new Set(['then', 'often', 'guards', 'why', 'better', 'try']);
/** The answer to this question may not be told yet. */
export const tooEarly = (q: Asked, l: Lesson): boolean => hiddenIn(l) && LATER.has(q.about);

/** What the coach says to a question of his. Null: the rules have no answer. `fen`: the board he sees. */
export function replyTo(q: Asked, l: Lesson, w: LessonWords, f: Facts, fen: string): string | null {
  const m = momentNow(l);
  const here = l.stage === 'hello' ? undefined : m;
  const out = !hiddenIn(l);
  switch (q.about) {
    case 'word': return (q.word && WORDS[q.word]?.means) || null;
    case 'mouse': return l.stage === 'mind' ? 'Any way you like: press an answer, type it, say it, or draw an arrow on the board.' : 'Any way you like: play it on the board, type it, or say it.';
    case 'colour': return m || l.live ? `You have the ${m?.color ?? l.live} pieces.` : null;
    case 'opening': return l.live && !f.opening ? null : f.opening ? `The opening is called ${f.opening}.` : 'I have no name for this opening.';
    case 'rival': return l.live && !f.theirs ? null : f.theirs ? `They had ${f.theirs} points${f.mine ? `, and you had ${f.mine}` : ''}.` : 'I don\'t know their rating.';
    case 'result': return f.result ? endWords(f.result, f.termination) : null;
    case 'left': {
      if (l.live) return null;
      const of = l.moments.length, n = l.i + 1;
      if (l.stage === 'hello') return of === 1 ? 'There is one moment to look at.' : of ? `There are ${of} moments to look at.` : null;
      if (l.over) return 'We\'re through. That was all.';
      return of === 1 ? 'This is the only one.' : `This is number ${n} of ${of}.${n === of ? ' It\'s the last one.' : ''}`;
    }
    case 'changed': return testNow(l)?.say ?? null;
    case 'turn': return here || l.live ? `It's ${(fen.split(' ')[1] === 'b' ? 'black' : 'white') === (here?.color ?? l.live) ? 'your' : 'their'} turn on this board.` : null;
    case 'theirs': return !here ? null : here.prev ? `Just before your move they played ${writeMove(here.prev.fen, here.prev.uci)}.` : 'That was the first move of the game.';
    case 'mine': return here ? `You played ${writeMove(here.fenBefore, here.uci)}.` : null;
    case 'clock': {
      if (!here) return null;
      if (here.clock === undefined) return 'I don\'t have the times of this game.';
      const had = here.clock + (here.spent ?? 0);
      return `You had ${clockWords(had)} left${here.spent !== undefined ? `, and you took ${seconds(here.spent)} for this move` : ''}.`;
    }
    case 'standing': {
      if (!here) return null;
      const before = `Before your move: ${low(standing(here.fenBefore, here.color, here.winBefore))}`;
      return out ? `${before} After it: ${low(chanceWords(here.winAfter))}.` : before;
    }
    case 'then': {
      if (!here || !out || !f.then) return null;
      const [a, b] = f.then;
      if (!a) return 'That was the last move of the game.';
      const they = writeMove(a.fen, a.uci), best = here.refutation[0];
      const first = (here.kind !== 'unsafe' && here.kind !== 'threat') || !best ? `They played ${they}.`
        : a.uci === best ? `They saw it and played ${they}.` : (a.loss ?? 100) < 5 ? `They played ${they}, and that was just as good.` : `They missed it and played ${they}.`;
      return b ? `${first} Then you played ${writeMove(b.fen, b.uci)}.` : first;
    }
    case 'often': {
      const h = here && out ? w.habit(here, 0) : null;
      if (!h) return here && out ? 'I don\'t count this kind, it comes in too many shapes.' : null;
      return h.n < 2 ? `It's rare for you: ${h.n === 1 ? 'once' : 'never'} in your last ${h.games} games.` : `${h.n} times in your last ${h.games} games.${h.first ? ' Nothing costs you more right now.' : ''}`;
    }
    case 'guards': return here && out && q.square ? guardsWords(fen, q.square, here.color) : null;
    case 'really': return out || l.runs[l.i]?.tries.length || (l.stage === 'show' && l.demo) ? w.talk.really() : null;
    default: return null;
  }
}

/** Weaker than the best move by less than this: a small thing. */
const LITTLE = 8;

export interface Tried {
  say: string;
  /** The moves that show it, the asked one first. */
  line: string[];
  /** Nothing is won or lost there: the engine likes one move more, or both the same, and the board alone does not say why. */
  bare?: true;
}

/**
 * "What if I play Nd4?", "And if he takes back?": looked up by the engine. Null: it cannot be played there.
 * `last`: the move that led to this position, when it is known: what is only taken back is not won.
 */
export async function tryOut(fen: string, uci: string, me: Color, look: Look, nodes: number, last?: PlayedMove): Promise<Tried | null> {
  const then = after(fen, uci);
  const c = then && load(then);
  if (!then || !c) return null;
  const own = (fen.split(' ')[1] === 'b' ? 'black' : 'white') === me;
  const mine = me === 'white' ? 'w' as const : 'b' as const;
  const theirs = mine === 'w' ? 'b' as const : 'w' as const;
  const it = writeMove(fen, uci);
  if (c.isCheckmate()) return { say: `${it} is checkmate.`, line: [uci] };
  if (!c.moves().length || c.isInsufficientMaterial()) return { say: `After ${it} the game is a draw.`, line: [uci] };
  const best = own ? (await look(fen, { nodes, multipv: 1 }))[0] : undefined;
  const r = (await look(then, { nodes, multipv: 1 }))[0];
  if (!r || (own && !best)) return null;
  const answer = writeMove(then, r.uci);
  const line = [uci, ...r.pv.slice(0, 3)];
  const wins = (side: Side) => winsBack(side, last, fen, [uci, ...r.pv], r, own ? theirs : mine);
  /** The answer, what it does on the board, and how he stands then. */
  const stands = (win: number): string => {
    const m = playUci(load(then)!, r.uci), next = m && r.pv[1] ? playUci(load(m.after)!, r.pv[1]) ?? undefined : undefined;
    const does = m && moveWords(m, own ? 'their' : 'your', own ? 'your' : 'their', next)?.text;
    return does ? `${answer}: ${does}. ${chanceWords(win)}.` : `${answer}, and ${low(chanceWords(win))}.`;
  };
  if (own) {
    const win = 100 - r.win, loss = best!.win - win;
    const top = writeMove(fen, best!.uci);
    if (r.mate !== undefined && r.mate > 0) return { say: `${it} loses at once: they play ${answer}, and it's checkmate soon.`, line };
    const won = wins(mine);
    const gets = r.mate !== undefined && r.mate < 0 ? ' It leads to checkmate.' : won ? ` It wins ${gainWords(won)}.` : '';
    if (uci === best!.uci) return { say: `${it} is the best move here.${gets}`, line };
    const same = loss < ABOUT_SAME;
    if (same && gets) return { say: `${it} is about as good as the best move, ${top}.${gets}`, line };
    const lost = wins(theirs);
    if (lost) return { say: `After ${it} they play ${answer} and win ${gainWords(lost)}.${same ? ' But nothing else is much better here.' : ''}`, line };
    // which of two equal moves the engine puts first is chance: what comes next says more
    if (same) return { say: `${it} is about as good as anything else here. They answer ${stands(win)}`, line, bare: true };
    if (gets) return { say: `${it} is good.${gets} But ${top} is even better.`, line };
    if (loss < LITTLE) return { say: `${it} is fine, only a little weaker than ${top}.`, line, bare: true };
    return { say: `${it} is weaker than ${top}. They answer ${stands(win)}`, line, bare: true };
  }
  if (r.mate !== undefined && r.mate > 0) return { say: `After ${it} you have a checkmate. It starts with ${answer}.`, line };
  if (r.mate !== undefined && r.mate < 0) return { say: `${it} would lead to checkmate. Your best answer is ${answer}.`, line };
  const lost = wins(theirs);
  if (lost) return { say: `${it} wins ${gainWords(lost)} for them. Your best answer is ${answer}.`, line };
  const won = wins(mine);
  if (won) return { say: `After ${it} you play ${answer} and win ${gainWords(won)}.`, line };
  return { say: `After ${it} you play ${stands(r.win)}`, line, bare: true };
}

/** He names only a piece: does it move in the answer to the open question? open: that takes another look of the engine. */
export function pieceIn(m: LessonMoment, piece: PieceSymbol): 'yes' | 'no' | 'open' {
  const c = load(askBoard(m));
  const moves = (uci?: string | null): PieceSymbol | undefined => (uci ? c?.get(uci.slice(0, 2) as Square)?.type : undefined);
  const right = moves(answerOf(m));
  if (right) return right === piece ? 'yes' : 'no';
  return moves(m.refutation[0]) === piece ? 'yes' : 'open';
}
