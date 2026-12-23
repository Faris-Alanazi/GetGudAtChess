// One message of his to the coach: which talk it belongs to, what the app adds to his words (the game, the board, the facts),
// and what is kept and told to the page at the end. How the answer is made is in reply.ts.
import type { GameAnalysis } from '../../src/contracts/types';
import type { BoardStateMsg, CoachMode } from '../../src/coach/protocol';
import { turnOf } from './bill';
import type { Part, StreamFn } from './claude';
import { checkCap, coachSettings } from './data';
import { applyBoardState, gameBits, gameHeader, type GameBits } from './game';
import { PAGES_FOR, systemOf } from './handbook';
import { runLessonTurn } from './lessonTurn';
import type { CoachEngine } from './nodeEngine';
import { runPlayTurn } from './playTurn';
import { readerFor } from './reader';
import { giveReply } from './reply';
import { readSaid, saidNote } from './said';
import { addHis, sessionFor, type CoachSessionRecord, type Emit } from './session';
import { runTalkTurn } from './talkTurn';
import { toneNote } from './tone';
import { toolDefsFor } from './toolDefs';
import { runTool } from './tools';

export { PAGES_FOR, loadHandbook } from './handbook';

/** Brief by default: at most this many sentences of a reply are shown and spoken; the rest is dropped. */
export const SENTENCE_CAP = 2;
/** After "Tell me more". */
export const SENTENCE_CAP_MORE = 4;
const MORE_RE = /\btell me more\b/i;
/** Room for thinking, tool calls and words together. */
const MAX_TOKENS = 12_000;
const MAX_LETTERS = 2000;
const POSITION = '[Position] The player set this position up on the Board page and asks about it. It is not from a saved game. The player may change the position between messages; the latest "[Board now]" is what they see.';

export interface ChatRequest {
  sessionId: string;
  gameId?: string;
  message: string;
  board?: BoardStateMsg;
  /** What the talk is about. Left out: a saved game (review). */
  mode?: CoachMode;
  /** What was said on the page since his last message here. */
  said?: unknown;
  /** An open talk: "Tell me more" about his evaluation (ProfileSpeed). */
  explain?: unknown;
  /** Where the lesson stands (LessonTurn). */
  lesson?: unknown;
  /** The game in progress (PlayContext): one that the coach has stopped, or one that goes on. */
  play?: unknown;
  /** A running game: the tone he has chosen, newer than the saved one when he has just changed it. */
  style?: unknown;
}

const MODES: readonly CoachMode[] = ['review', 'position', 'lesson', 'talk', 'play'];
/** What a talk is about. A saved game when the page does not say. */
export const modeOf = (raw: unknown): CoachMode => MODES.find((m) => m === raw) ?? 'review';

/** What the page sends, as a request. What is odd in its parts is dealt with where they are used. */
export const requestOf = (sessionId: string, body: Record<string, unknown>): ChatRequest => ({
  sessionId,
  gameId: typeof body.gameId === 'string' ? body.gameId : undefined,
  message: String(body.message ?? ''),
  board: body.board as BoardStateMsg | undefined,
  mode: modeOf(body.mode),
  said: body.said,
  explain: body.explain,
  lesson: body.lesson,
  play: body.play,
  style: body.style,
});

export interface ChatDeps { stream: StreamFn; engine: CoachEngine; skipCap?: boolean; analyses?: Record<string, GameAnalysis> }

export async function runChatTurn(req: ChatRequest, emit: Emit, deps: ChatDeps): Promise<CoachSessionRecord> {
  if (!deps.skipCap) await checkCap();
  const mode: CoachMode = req.mode ?? 'review';
  if (mode === 'lesson') return runLessonTurn(req, emit, deps);
  if (mode === 'talk') return runTalkTurn(req, emit, deps);
  if (mode === 'play') return runPlayTurn(req, emit, deps);
  const { chatModel } = await coachSettings();
  const s = await sessionFor(req.sessionId, mode, mode === 'review' ? req.gameId : undefined, chatModel);

  // what the app adds to his words. Anything odd in it is told to the page, and nothing is kept.
  const content: Part[] = [];
  const add = (text: string | undefined) => { if (text) content.push({ type: 'text', text }); };
  const first = s.messages.length === 0;
  let bits: GameBits = {};
  let board = req.board;
  if (mode === 'position') {
    board = board && { fen: board.fen, ply: 0, inSideLine: false };
    if (first) add(POSITION);
  } else {
    bits = await gameBits(s.gameId, deps.analyses);
    if (first && bits.game) add(gameHeader(bits));
  }
  add(await toneNote(s));
  add(applyBoardState(s, bits, board));
  add(saidNote(readSaid(req.said)));
  const text = String(req.message ?? '').slice(0, MAX_LETTERS).trim() || 'Go on.';
  add(text);
  addHis(s, req.said, text, { ply: s.view?.ply, fen: s.view?.fen });
  s.messages.push({ role: 'user', content });

  return turnOf(s, emit, async () => giveReply({
    s, emit, stream: deps.stream,
    ask: { system: await systemOf(s, PAGES_FOR[mode]), tools: toolDefsFor(mode), messages: s.messages, maxTokens: MAX_TOKENS, effort: 'medium', grows: true },
    cap: MORE_RE.test(text) ? SENTENCE_CAP_MORE : SENTENCE_CAP,
    reader: readerFor(s, bits),
    run: (name, input, out) => runTool({ s, ...bits, engine: deps.engine, emit: out }, name, input),
  }));
}
