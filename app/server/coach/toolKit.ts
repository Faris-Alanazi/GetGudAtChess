// What every tool of the coach needs: what it is given, how it reads its arguments, how it refuses, and how the moves and
// positions of its answer become something the coach may talk about.
import { Chess } from 'chess.js';
import type { Color, EngineLine, GameAnalysis, GameRecord, ParsedGame, PieceRole } from '../../src/contracts/types';
import { DRILL_ACCEPT_WITHIN } from '../../src/contracts/config';
import { formatScore, scoreFromWin } from '../../src/core/win';
import { explainMove, type WhyInput } from '../../src/core/why';
import { sanToWords, type CoachAction, type CoachEvent } from '../../src/coach/protocol';
import { addMark, type MoveMark } from './drawing';
import { describePosition, findMentions, kingHangs, normSan, playLine, tidyFen, uciLineToSan, validFen, type PlayedMove } from './check';
import type { CoachEngine } from './nodeEngine';
import { report, type CoachSessionRecord, type Incident } from './session';
import { hisSide } from './sides';

export interface ToolCtx {
  s: CoachSessionRecord;
  game?: GameRecord;
  analysis?: GameAnalysis;
  parsed?: ParsedGame;
  /** His colour, where no game says it. */
  him?: Color;
  engine: CoachEngine;
  emit: (e: CoachEvent) => void;
}

/** `ends`: nothing more is asked of the model in this turn. */
export interface ToolOutcome { content: string; isError: boolean; ends?: boolean }

export type Input = Record<string, unknown>;
export type Handler = (ctx: ToolCtx, input: Input) => Promise<unknown>;

export const SIDE = (fen: string) => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** After an update the app counts his games once more (store/opponentSides.ts). Until that is done a search finds too little. */
export const stillCounting = (waiting: number) => (waiting ? {
  games_still_being_counted: waiting,
  what_that_means: 'The app was updated and is counting these games once more. It does that by itself while it is open, and it takes a few minutes. They are missing here, so finding little or nothing proves nothing. Tell him that you are still counting his games and that he can ask again in a few minutes.',
} : {});

// ---------- arguments ----------

/** `kind` null: the coach only asked, and no is the answer ("can he castle?"). That is not one of the times he was stopped. */
export class Refusal extends Error {
  constructor(message: string, public kind: Incident['kind'] | null = 'refused_action') {
    super(message);
  }
}

export function fenAt(ctx: ToolCtx, ply: number): string | undefined {
  const moves = ctx.parsed?.moves;
  if (!moves) return undefined;
  if (ply === 0) return moves[0]?.fenBefore ?? ctx.parsed!.startFen;
  return moves[ply - 1]?.fenAfter;
}

export function shownFen(ctx: ToolCtx): string {
  return ctx.s.view?.fen ?? ctx.s.board?.fen ?? fenAt(ctx, ctx.parsed?.moves.length ?? 0) ?? new Chess().fen();
}

/** The position a tool is asked about: the one given, or the one on the board. Only what can happen in a game goes to the engine. */
export function fenArg(ctx: ToolCtx, input: Record<string, unknown>): string {
  const fen = input.fen === undefined ? shownFen(ctx) : input.fen;
  if (!validFen(fen)) throw new Refusal(`"${String(fen)}" is not a valid position.`, 'bad_tool_input');
  if (kingHangs(fen)) throw new Refusal('In this position the side to move could take the king. No game gets there.', 'bad_tool_input');
  return tidyFen(fen);
}

export function intArg(input: Record<string, unknown>, key: string, min: number, max: number): number {
  const v = input[key];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new Refusal(`${key} must be a whole number from ${min} to ${max}; got ${JSON.stringify(v)}.`, 'bad_tool_input');
  }
  return v;
}

export function strArg(input: Record<string, unknown>, key: string, maxLen: number, required = true): string | undefined {
  const v = input[key];
  if (v === undefined && !required) return undefined;
  if (typeof v !== 'string' || !v.trim() || v.length > maxLen) {
    throw new Refusal(`${key} must be a short text (at most ${maxLen} characters).`, 'bad_tool_input');
  }
  return v.trim();
}

/** One word out of a few; undefined when it was left out. */
export function oneOf<T extends string>(input: Input, key: string, words: readonly T[]): T | undefined {
  const v = input[key];
  if (v === undefined) return undefined;
  if (!words.includes(v as T)) throw new Refusal(`${key} must be one of ${words.join(', ')}.`, 'bad_tool_input');
  return v as T;
}

/** Moves played one after the other from a position, in SAN or UCI; undefined when they were left out. */
export function movesArg(input: Input, key: string, from: string, max: number): PlayedMove[] | undefined {
  const v = input[key];
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > max || v.some((m) => typeof m !== 'string')) throw new Refusal(`${key} must be a list of moves, at most ${max}.`, 'bad_tool_input');
  const r = playLine(from, v as string[]);
  if (!r.ok) throw new Refusal(`Move ${r.index + 1} (${r.move}) is not legal there.`);
  return r.moves;
}

/** Yes or no; undefined when it was left out. */
export function boolArg(input: Input, key: string): boolean | undefined {
  const v = input[key];
  if (v !== undefined && typeof v !== 'boolean') throw new Refusal(`${key} must be true or false.`, 'bad_tool_input');
  return v;
}

/** A day written "2026-12-23", as the first moment of it on his computer's clock; undefined when it was left out. */
export function dayArg(input: Input, key: string): number | undefined {
  const v = input[key];
  if (v === undefined) return undefined;
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()) : null;
  const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!d || d.getDate() !== Number(m[3])) throw new Refusal(`${key} must be a day like 2026-12-23.`, 'bad_tool_input');
  return d.getTime();
}

export function plyCount(ctx: ToolCtx): number {
  if (!ctx.parsed) throw new Refusal('No game is open in this session.', 'bad_tool_input');
  return ctx.parsed.moves.length;
}

/**
 * The coach's board numbers count steps from the start of the game (1 = after the first move played), as the review
 * page does. The saved analysis and the ledger name a move by the game's own ply, which is larger for a game from a
 * set-up position (Black's move 30 is ply 60). This finds the step of the move with that ply.
 */
export function stepOfPly(ctx: ToolCtx, ply: number): number {
  const i = ctx.parsed?.moves.findIndex((m) => m.ply === ply) ?? -1;
  return i >= 0 ? i + 1 : ply;
}

// ---------- answers ----------

export const r1 = (n: number) => Math.round(n * 10) / 10;

/** Remembers a fact about a move, to colour what the app draws when the coach names it. */
export function mark(ctx: ToolCtx, fen: string, san: string | undefined, m: MoveMark) {
  if (san) addMark((ctx.s.marks ??= {}), fen, san, m);
}

export function markLines(ctx: ToolCtx, fen: string, lines: EngineLine[]) {
  const top = lines[0]?.win;
  for (const l of lines) if (top !== undefined && l.win >= top - DRILL_ACCEPT_WITHIN) mark(ctx, fen, l.san, 'good');
}

/** The colour he has in what is talked about; undefined for a position of nobody's game. */
export const himOf = (ctx: Pick<ToolCtx, 'him' | 'game'>): Color | undefined => ctx.him ?? ctx.game?.playerColor;

/** Winning chance for the side to move -> for the player (when his colour is known). */
export function forPlayer(ctx: ToolCtx, fen: string, winForSideToMove: number): number | undefined {
  const him = himOf(ctx);
  return him && r1(SIDE(fen) === him ? winForSideToMove : 100 - winForSideToMove);
}

export function moveWords(san: string) {
  return { san, words: sanToWords(san) };
}

export function lineOut(fen: string, l: EngineLine) {
  const sans = uciLineToSan(fen, l.pv, 6);
  return {
    move: moveWords(l.san),
    winning_chance_for_side_to_move: r1(l.win),
    score_in_pawns_for_side_to_move: formatScore(scoreFromWin(l.win)),
    ...(l.mate !== undefined ? { mate_in: l.mate } : {}),
    line: sans.map(moveWords),
  };
}

export function positionResult(fen: string) {
  const c = new Chess(fen);
  return {
    fen,
    position: describePosition(fen),
    over: c.isCheckmate() ? 'checkmate' : c.isStalemate() ? 'stalemate' : c.isDraw() ? 'draw' : undefined,
  };
}

/**
 * The reason a move is bad, as checked steps written the way the coach speaks ("you" is the one who moved when `mine`,
 * otherwise "they"). Worked out by code from the board and the engine's lines (src/core/why.ts).
 */
export function whyLines(i: WhyInput): { said_as: string; steps: string[] } | undefined {
  const w = explainMove(i);
  if (!w) return undefined;
  return {
    said_as: i.mine ? '"you" is the player, "they" is the opponent' : '"they" is the opponent (who made this move), "you" is the player',
    steps: w.steps.map((s) => `(on the position ${s.where} the move) ${s.text}`),
  };
}

export function setView(ctx: ToolCtx, v: CoachSessionRecord['view']) {
  ctx.s.view = v;
}

export function act(ctx: ToolCtx, a: CoachAction) {
  ctx.emit({ type: 'action', action: a });
}

// ---------- what the coach may talk about ----------

const FULL_SAN_RE = /^(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|[a-h](x[a-h])?[1-8](=[QRBN])?)[+#]?$/;

/**
 * Every move and position in a tool result, or in the facts the app gives, becomes something the coach may talk about.
 * `him`: the side the player has on these boards, when they are his.
 */
export function learn(s: CoachSessionRecord, v: unknown, him?: Color, depth = 0): void {
  if (depth > 8 || v == null) return;
  if (typeof v === 'string') {
    if (FULL_SAN_RE.test(v)) {
      const san = normSan(v);
      if (!s.allowedSans.includes(san)) s.allowedSans.push(san);
    } else if (v.includes('/') && v.length > 20 && validFen(v)) {
      if (him) hisSide(s, v, him);
      if (s.knownFens.includes(v)) return;
      s.knownFens.push(v);
      if (s.knownFens.length > 300) s.knownFens.shift();
    }
    return;
  }
  if (Array.isArray(v)) for (const x of v) learn(s, x, him, depth + 1);
  else if (typeof v === 'object') for (const x of Object.values(v as Record<string, unknown>)) learn(s, x, him, depth + 1);
}

const LETTER: Partial<Record<PieceRole, string>> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N' };
/** The moves named inside longer texts of the app (the player file, what was said in an earlier talk) may be said again. */
export function learnText(s: CoachSessionRecord, v: unknown): void {
  if (v && typeof v === 'object') for (const x of Object.values(v)) learnText(s, x);
  if (typeof v !== 'string') return;
  for (const m of findMentions(v)) {
    if (m.kind === 'san') learn(s, m.text);
    else if (m.kind === 'castle') learn(s, m.side === 'short' ? 'O-O' : 'O-O-O');
    // "bishop takes e5": the check knows a move in words by its piece and its square
    else if (m.kind === 'spoken') learnWords(s, `${m.role ? LETTER[m.role] ?? '' : ''}${m.capture ? 'x' : ''}${m.to}`);
  }
}
function learnWords(s: CoachSessionRecord, move: string): void {
  if (!s.allowedSans.includes(move)) s.allowedSans.push(move);
}

/** A call that is not run: the coach reads why, and he can see it among the incidents (`kind` null: he need not). */
export async function refused(ctx: Pick<ToolCtx, 's' | 'emit'>, name: string, input: unknown, reason: string, kind: Incident['kind'] | null = 'bad_tool_input'): Promise<ToolOutcome> {
  if (kind) await report(ctx.s, ctx.emit, { kind, tool: name, attempted: JSON.stringify(input ?? null), reason });
  return { content: JSON.stringify({ accepted: false, refused: reason }), isError: true };
}
