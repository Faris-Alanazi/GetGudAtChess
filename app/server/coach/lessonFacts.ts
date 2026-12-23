// Where a lesson stands when he says something. The page says which moment it is and which question is open; everything else is
// worked out here: the moment itself, from the saved game or the game in progress, the boards his words can be about, and what
// the coach is told. While a question is open it is not told the answer: what it does not know it cannot give away.
import type { GameAnalysis } from '../../src/contracts/types';
import type { LessonMind, LessonTurn } from '../../src/coach/protocol';
import { askBoard, fearBoard, planBoard, writeMove } from '../../src/coach/brain/judge';
import type { MoveBoard } from '../../src/coach/brain/hear/moves';
import { questionOf, sceneWords } from '../../src/coach/brain/lesson';
import { allMoments, momentInPlay, momentOf, type LessonMoment } from '../../src/coach/brain/moments';
import { NAME, chanceWords, clockWords, seconds } from '../../src/coach/brain/scene';
import { questionWords } from '../../src/framework/lines';
import { isStyle } from '../../src/coach/brain/talk';
import { Chess } from 'chess.js';
import { describePosition, playMove, uciLineToSan, validFen } from './check';
import { forgetCache } from './data';
import { gameBits, type GameBits } from './game';
import type { Asked } from './lessonGuard';
import type { CoachEngine } from './nodeEngine';
import { PLAY_CHECK_NODES, lastMoveFacts, parsePlay, playGame } from './play';
import { plainLine, readSaid } from './said';
import { betterLine, problemOf, type Stop } from './stopSecret';

/** Told to him as it is: plain words. */
export class LessonError extends Error {}

const TALK_LINES = 12;
const TRIES = 10;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const QUESTIONS: readonly unknown[] = ['mind', 'show_plan', 'show_fear', 'find', 'test', null];

/** What the page says, read with care. */
export function readTurn(raw: unknown): LessonTurn {
  const t = (raw ?? {}) as Record<string, unknown>;
  const odd = (what: string): never => { throw new LessonError(`I lost the thread of this lesson (${what}). Open it again.`); };
  const whole = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 ? Math.min(v, max) : 1);
  if (typeof t.ply !== 'number' || !Number.isInteger(t.ply) || t.ply < 1) odd('no move');
  if (!QUESTIONS.includes(t.open)) odd('no question');
  if (!validFen(t.fen)) odd('no board');
  const open = t.open as LessonTurn['open'];
  const text = (v: unknown, max = 300) => (typeof v === 'string' ? plainLine(v, max) : '');
  const x = (t.test ?? {}) as Record<string, unknown>;
  const test = validFen(x.fen) && typeof x.uci === 'string' && playMove(x.fen, x.uci) ? { fen: x.fen, uci: x.uci, question: text(x.question) } : undefined;
  if (open === 'test' && !test) odd('no test');
  const b = t.before as Record<string, unknown> | undefined;
  const before = b && typeof b === 'object' && QUESTIONS.includes(b.open) && text(b.took) ? { open: b.open as LessonTurn['open'], ...(text(b.asked) ? { asked: text(b.asked) } : {}), took: text(b.took) } : undefined;
  const tries = Array.isArray(t.tries) ? t.tries.filter((u): u is string => typeof u === 'string' && UCI.test(u)).slice(-TRIES) : [];
  return {
    ply: t.ply as number, i: whole(t.i, 20), of: whole(t.of, 20), style: isStyle(t.style) ? t.style : 'straight', open,
    ...(open !== null ? {} : t.hidden === true ? { hidden: true } : t.reason === true ? { reason: true } : {}),
    ...(text(t.asked) ? { asked: text(t.asked) } : {}),
    talk: readSaid(t.talk).slice(-TALK_LINES), fen: t.fen as string,
    ...(tries.length ? { tries } : {}), ...(open === 'test' ? { test } : {}), ...(before ? { before } : {}),
  };
}

export interface Scene {
  m: LessonMoment;
  turn: LessonTurn;
  /** What is open: a question, `soon` (the question about this moment is still to come), or null: the answer is out. */
  open: Asked | null;
  /** A game that is still being played, stopped at his last move. */
  live: boolean;
  /** The move numbers of his other costly moves later in this game: they may come up in this lesson yet. */
  later: number[];
  openingName?: string;
}

const FALLBACK = 'I can\'t find that moment of the game. Open the lesson again.';

function savedMoment({ game, analysis }: GameBits, ply: number): { m: LessonMoment; later: number[] } | null {
  if (!game || !analysis) return null;
  const all = allMoments(game, analysis);
  const later = all.filter((x) => x.ply > ply).map((x) => x.moveNumber);
  const known = all.find((x) => x.ply === ply);
  if (known) return { m: known, later };
  // smaller than what a lesson stops at, but the page shows it: worked out the same way
  const e = analysis.ledger.find((x) => x.ply === ply);
  const rec = analysis.moves.find((x) => x.ply === ply);
  const m = e && rec?.isPlayer ? momentOf(game.id, rec, e, analysis.moves.find((x) => x.ply === ply - 1)) : null;
  return m && { m, later };
}

/** The lesson as it stands, from the game's id or the game in progress. */
export async function sceneOf(raw: { gameId?: string; play?: unknown; lesson?: unknown }, engine: CoachEngine, extra?: Record<string, GameAnalysis>): Promise<{ scene: Scene; bits: GameBits }> {
  const turn = readTurn(raw.lesson);
  let bits: GameBits;
  let found: { m: LessonMoment; later: number[] } | null;
  if (raw.play) {
    const play = parsePlay(raw.play);
    // the page's own check of the move is still known here, so both speak about the same thing
    const facts = await lastMoveFacts(engine, play, PLAY_CHECK_NODES.fast);
    bits = playGame(play);
    const prev = bits.parsed!.moves.at(-2);
    const m = momentInPlay(facts, 'live', prev && { fen: prev.fenBefore, uci: prev.uci, san: prev.san });
    found = m && { m, later: [] };
  } else {
    if (!raw.gameId) throw new LessonError('I don\'t know which game this is. Open the lesson again.');
    bits = await gameBits(raw.gameId, extra);
    found = savedMoment(bits, turn.ply);
    if (!found) {
      // checked a moment ago: what was read before does not have it yet
      forgetCache();
      bits = await gameBits(raw.gameId, extra);
      if (!bits.game) throw new LessonError('I can\'t find that game any more.');
      found = savedMoment(bits, turn.ply);
    }
  }
  if (!found) throw new LessonError(FALLBACK);
  const open = turn.open ?? (turn.hidden ? 'soon' : null);
  // a slip nobody can see at the board is told at once: there is nothing to find
  const openingName = bits.game?.openingName;
  return { scene: { ...found, turn, live: !!raw.play, open: open === 'find' && !found.m.ask ? null : open, ...(openingName ? { openingName } : {}) }, bits };
}

// ---------- boards ----------

/** The board on which a move he names is played, for the open question. For "What did you have in mind?" it depends on what he had. */
export function boardFor({ m, open }: Pick<Scene, 'm' | 'open'>, mind?: LessonMind): MoveBoard | null {
  const at = (uci: string | undefined) => (uci ? { last: uci.slice(2, 4) } : {});
  const plan = planBoard(m), fear = fearBoard(m);
  const his: MoveBoard | null = plan ? { fen: plan, me: m.color, ...at(m.uci), threats: true } : null;
  const theirs: MoveBoard | null = fear ? { fen: fear, me: m.color, ...at(m.prev?.uci), threats: true } : null;
  if (open === 'show_plan') return his;
  if (open === 'show_fear') return theirs;
  if (open === 'find') return { fen: askBoard(m), me: m.color, ...at(m.ask === 'reply' ? m.uci : m.prev?.uci), threats: m.ask === 'threat', bothSides: m.ask !== 'move' };
  if (open === 'mind') return mind === 'fear' ? theirs : mind === 'win' || mind === 'plan' ? his : null;
  return null;
}
/** "I didn't see that he could take it": the board after his move, with them to move. */
export const replyBoard = ({ m }: Pick<Scene, 'm'>): MoveBoard => ({ fen: m.fenAfter, me: m.color, last: m.uci.slice(2, 4) });

/** Every move that can be named there. What takes is said in words, because that is how he says it. */
function movesOn(fen: string): string {
  const all = new Chess(fen).moves({ verbose: true });
  const takes = all.filter((x) => x.captured).map((x) => `${x.san} (${NAME[x.piece]} takes ${NAME[x.captured!]})`);
  const rest = all.filter((x) => !x.captured).map((x) => x.san);
  return [takes.length ? `Takes: ${takes.join(', ')}.` : '', rest.length ? `Others: ${rest.join(' ')}.` : ''].filter(Boolean).join(' ');
}

// ---------- what fits now ----------

export type Do = 'answer' | 'which' | 'hint' | 'show' | 'skip' | 'next' | 'test' | 'more' | 'repeat' | 'wait' | 'back' | 'style' | 'takeBack' | 'keep';
const MOVE_STEPS: readonly Do[] = ['answer', 'which', 'skip', 'show', 'wait', 'repeat', 'style'];
const FITS: Record<Asked | 'out', readonly Do[]> = {
  mind: ['answer', 'skip', 'show', 'wait', 'repeat', 'style'],
  show_plan: MOVE_STEPS,
  show_fear: MOVE_STEPS,
  find: ['answer', 'which', 'hint', 'show', 'skip', 'wait', 'repeat', 'style'],
  test: ['answer', 'show', 'skip', 'wait', 'repeat', 'style'],
  soon: ['next', 'show', 'wait', 'repeat', 'style'],
  out: ['next', 'test', 'more', 'show', 'wait', 'repeat', 'style'],
};
/** In a game that is still going on there is one question, and he goes on by taking his move back or keeping it. */
const LIVE_OUT: readonly Do[] = ['show', 'wait', 'repeat', 'style'];
const HIS_MOVE: readonly Do[] = ['takeBack', 'keep'];
export const stepsFor = (x: Pick<Scene, 'open' | 'live' | 'turn'>): Do[] => [...(x.open === null && x.live ? LIVE_OUT : FITS[x.open ?? 'out']), ...(x.live ? HIS_MOVE : []), ...(x.turn.before ? ['back' as const] : [])];

// ---------- what the coach is told ----------

const side = (c: 'white' | 'black') => (c === 'white' ? 'White' : 'Black');
const block = (title: string, ...lines: (string | false | undefined)[]): string => [`[${title}]`, ...lines.filter(Boolean)].join('\n');

function opening(x: Scene): string {
  const { m, turn, live } = x;
  const mine = writeMove(m.fenBefore, m.uci);
  return block('Lesson',
    live
      ? `A game that is still going on. The player has ${side(m.color)} and just played ${mine}${m.prev ? `, after ${writeMove(m.prev.fen, m.prev.uci)}` : ''}. You stopped the game there.`
      : `A saved game, moment ${turn.i} of ${turn.of}. The player had ${side(m.color)}.${x.openingName ? ` Opening: ${x.openingName}.` : ''} The page told the player: "${sceneWords({ ...m, decided: false })}"`,
    m.spent !== undefined && `The player took ${seconds(m.spent)} for the move${m.clock !== undefined ? ` and had ${clockWords(m.clock)} left` : ''}.`,
    `Style: ${turn.style}.`);
}

/** What the open question asks, in plain words: for "I don't understand the question". */
function meaning({ m, open, turn }: Scene): string {
  const mine = writeMove(m.fenBefore, m.uci);
  switch (open) {
    case 'mind': return `What was the player thinking when they played ${mine}? Every answer is fine, there is no right or wrong.`;
    case 'show_plan': return `Which move did the player want to play next, after ${mine}? On this board the opponent does nothing, so it is the player's turn again.`;
    case 'show_fear': return `Which move of the opponent was the player worried about? The board is the one before ${mine}, with the opponent to move.`;
    case 'test': return `A made-up position: the same moment with one thing changed. "${turn.test!.question}" The player says yes or no.`;
    case 'soon': return 'Nothing is asked just now. The player looks at what you both said so far. The question about this moment comes next, so nothing may be given away yet.';
    default: return m.ask === 'reply' ? `What does the opponent play after ${mine}? It is the opponent's turn on this board.`
      : m.ask === 'threat' ? `What did the opponent threaten? The board is the one before ${mine}, as if it were the opponent's turn once more.`
        : `Which move is better than ${mine}? The board is the one before it, and it is the player's turn.`;
  }
}

function namedOn(x: Scene): string[] {
  const { m, open } = x;
  const mine = writeMove(m.fenBefore, m.uci);
  if (open !== 'mind') { const b = boardFor(x); return b ? [movesOn(b.fen)] : []; }
  const plan = boardFor(x, 'plan'), fear = boardFor(x, 'fear');
  return [
    ...(plan ? [`move, as the player's next move (after ${mine}, had the opponent done nothing). ${movesOn(plan.fen)}`] : []),
    ...(fear ? [`move, as the opponent's move the player was worried about (before ${mine}). ${movesOn(fear.fen)}`] : []),
    `reply, as the opponent's answer to ${mine} that the player did not see. ${movesOn(replyBoard(x).fen)}`,
  ];
}

const spokenSoFar = (t: LessonTurn): string => (t.talk.length ? block('Said so far about this moment', ...t.talk.map((l) => `${l.who === 'you' ? 'Player' : 'You'}: ${l.text}`)) : '');
const fits = (x: Scene): string => `[Steps that fit now] ${stepsFor(x).join(', ')}.`;
/** His words; or, when he has asked nothing and the board shows no reason, what the page asks for him. */
function asked({ m, turn }: Scene, words: string): string {
  if (!turn.reason) return `[The player says]\n${words}`;
  return block('The app asks, the player has said nothing',
    `The page could only tell the player that the engine rates ${writeMove(m.fenBefore, m.best.uci)} higher than ${writeMove(m.fenBefore, m.uci)}. That is no reason. Give the real one, in two or three short sentences: what the better move does on this board, and what the played move lets the opponent do.`,
    'Name the pieces and squares the player can see. The lines above show what follows; check with a tool what they leave open. One idea, the biggest one. If it is only a small thing, say so.');
}
const joined = (...parts: string[]): string => parts.filter(Boolean).join('\n\n');

/** While a question is open: what he sees, what can be named, and his words. The answer is not in it. */
export function openMessage(x: Scene, words: string): string {
  const { turn, open } = x;
  const board = boardFor(x);
  const moves = namedOn(x);
  const tried = open === 'find' && turn.tries?.length ? turn.tries.map((u) => writeMove(board!.fen, u)).join(', ') : '';
  return joined(
    opening(x),
    block(open === 'soon' ? 'No question is open' : 'The open question', turn.asked && `"${turn.asked}"`, meaning(x)),
    block('The board the player sees', describePosition(open === 'test' ? turn.test!.fen : board?.fen ?? turn.fen)),
    moves.length ? block('Moves that can be named', ...moves) : '',
    tried ? `[Tries] Tried already, and wrong: ${tried}. Do not send these again.` : '',
    turn.before ? block('The question before this one', turn.before.asked && `"${turn.before.asked}"`, `You understood: "${turn.before.took}". If the player says now that this was not what they meant, the step is back.`) : '',
    spokenSoFar(turn),
    fits(x),
    `[The player says]\n${words}`,
  );
}

/** Once the answer is out: the checked reason and the engine's lines. What comes later in this lesson stays a surprise.
 *  `stop`: in a running game the better move is a matter of its own (stopSecret.ts). */
export function outMessage(x: Scene, words: string, stop?: Stop | null): string {
  const { m, turn, live, later } = x;
  const mine = writeMove(m.fenBefore, m.uci);
  const answer = uciLineToSan(m.fenAfter, m.refutation, 7);
  const said = turn.fen === m.fenAfter ? `The board after ${mine}.` : turn.fen === m.fenBefore ? `The board before ${mine}.` : '';
  return joined(
    opening(x),
    block(`What went wrong with ${mine}, checked`, ...(stop ? problemOf(m) : m.why.steps).map((s, k) => `${k + 1}. (${s.where === 'after' ? 'after' : 'before'} the move) ${s.text}`),
      answer.length > 0 && `Their best answer and what follows: ${answer.join(' ')}.`,
      !stop && betterLine(m),
      `Before the move: ${chanceWords(m.winBefore)}. After it: ${chanceWords(m.winAfter)}.${m.decided ? ' This move decided the game.' : ''}`,
      !stop && `The question that catches it, as the page shows it: "${questionWords(questionOf(m))}"`,
      `FEN before the move: ${m.fenBefore}`, `FEN after the move: ${m.fenAfter}`),
    stop?.note ?? '',
    turn.i < turn.of && later.length ? `[Still to come] The player's other costly moves in this game, at ${later.length === 1 ? `move ${later[0]}` : `moves ${later.slice(0, -1).join(', ')} and ${later.at(-1)}`}, may come up later in this lesson: say nothing about them now.` : '',
    live ? '[The game goes on] The player can take the move back or keep it. When they say that they want one of the two, do it: lesson_step with takeBack or keep. It is their decision: never do it because you would.' : '',
    block('Board now', said, describePosition(turn.fen), `FEN: ${turn.fen}`),
    spokenSoFar(turn),
    fits(x),
    asked(x, words),
  );
}

/** The next thing he says about the same moment: only what is new since then. */
export function goOnMessage(x: Scene, words: string, known: ReadonlySet<string>, more = ''): string {
  const news = x.turn.talk.filter((l) => !known.has(l.text));
  return joined(
    news.length ? block('Said on the page since then', ...news.map((l) => `${l.who === 'you' ? 'Player' : 'You'}: ${l.text}`)) : '',
    more,
    block('Board now', describePosition(x.turn.fen), `FEN: ${x.turn.fen}`),
    fits(x),
    asked(x, words),
  );
}
