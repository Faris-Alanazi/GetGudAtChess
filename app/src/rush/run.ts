// One rush run as pure steps (start, judge a move, save), and the steps, arrows and words of an answer on any practice page.
import { Chess, type Square } from 'chess.js';
import { rushRating } from './picker';
import { RUSH } from './themes';
import type { FocusKey, RushItem, RushMode, RushPuzzle, RushRun, RushTheme } from './types';

export interface RunState {
  mode: RushMode;
  focus: FocusKey[];
  startedAt: number;
  endsAt: number | null;
  score: number;
  strikes: number;
  items: RushItem[];
  current: { puzzle: RushPuzzle; step: number; fen: string; since: number } | null;
  over: boolean;
}

export const MODE_MS: Record<RushMode, number | null> = { clock5: RUSH.clock5, clock3: RUSH.clock3, noclock: null };

/** The position after a uci move, or null when the move is not legal. */
export function applyUci(fen: string, uci: string): { fen: string; mate: boolean; san: string } | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return { fen: c.fen(), mate: c.isCheckmate(), san: m.san };
  } catch {
    return null;
  }
}

export function startRun(mode: RushMode, focus: FocusKey[], now: number): RunState {
  const ms = MODE_MS[mode];
  return {
    mode, focus: [...focus], startedAt: now, endsAt: ms === null ? null : now + ms,
    score: 0, strikes: 0, items: [], current: null, over: false,
  };
}

function itemOf(p: RushPuzzle, ok: boolean, ms: number, played?: string): RushItem {
  const it: RushItem = { puzzleId: p.id, source: p.source, themes: p.themes, rating: p.rating, ok, ms, fen: p.fen, solution: p.solution };
  if (played !== undefined) it.played = played;
  return it;
}

export function playMove(s: RunState, uci: string, now: number): { state: RunState; result: 'wrong' | 'continue' | 'solved'; reply?: string } {
  const cur = s.current;
  if (s.over || !cur) return { state: s, result: 'wrong' };
  const p = cur.puzzle;
  const move = uci.toLowerCase();
  const after = applyUci(cur.fen, move);
  const right = !!after && (
    p.source === 'own'
      ? !!p.accepted?.includes(move)
      : move === p.solution[cur.step] || after.mate
  );
  const ms = Math.max(0, now - cur.since);
  if (!right) {
    const strikes = s.strikes + 1;
    return {
      state: { ...s, strikes, items: [...s.items, itemOf(p, false, ms, move)], current: null, over: strikes >= RUSH.strikes },
      result: 'wrong',
    };
  }
  const reply = p.solution[cur.step + 1];
  const last = after!.mate || p.source === 'own' || cur.step + 2 >= p.solution.length;
  const next = !last && reply ? applyUci(after!.fen, reply) : null;
  if (last || !next) {
    return { state: { ...s, score: s.score + 1, items: [...s.items, itemOf(p, true, ms)], current: null }, result: 'solved' };
  }
  return { state: { ...s, current: { ...cur, step: cur.step + 2, fen: next.fen } }, result: 'continue', reply };
}

export function toRun(s: RunState, now: number): RushRun {
  const end = s.endsAt === null ? now : Math.min(now, s.endsAt);
  return {
    id: `rush-${s.startedAt}`, at: s.startedAt, mode: s.mode, focus: s.focus, score: s.score,
    strikes: s.strikes, ms: Math.max(0, end - s.startedAt), items: s.items,
  };
}

/** Every position of a solution, for "Show the answer": [start, after move 1, after move 2...]. */
export function answerSteps(fen: string, solution: string[]): { fen: string; uci?: string; san?: string }[] {
  const out: { fen: string; uci?: string; san?: string }[] = [{ fen }];
  let f = fen;
  for (const u of solution) {
    const a = applyUci(f, u);
    if (!a) break;
    out.push({ fen: a.fen, uci: u, san: a.san });
    f = a.fen;
  }
  return out;
}

const PIECE_WORDS: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/**
 * A move in plain words with both squares and what it takes: "knight from g1 to f3", "pawn from e4 takes the pawn
 * on d5", "pawn from b7 to b8, becomes a queen", "king from e1 to g1, castling short". Reads well after "the".
 */
export function moveWords(fen: string, uci: string): string {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    const end = c.isCheckmate() ? ', checkmate' : c.inCheck() ? ', check' : '';
    if (m.isKingsideCastle()) return `king from ${m.from} to ${m.to}, castling short${end}`;
    if (m.isQueensideCastle()) return `king from ${m.from} to ${m.to}, castling long${end}`;
    const verb = !m.captured
      ? `to ${m.to}`
      : m.isEnPassant()
        ? `takes the pawn on ${m.to[0]}${m.from[1]} in passing and lands on ${m.to}`
        : `takes the ${PIECE_WORDS[m.captured]} on ${m.to}`;
    const promo = m.promotion ? `, becomes a ${PIECE_WORDS[m.promotion]}` : '';
    return `${PIECE_WORDS[m.piece]} from ${m.from} ${verb}${promo}${end}`;
  } catch {
    return `${uci.slice(0, 2)} to ${uci.slice(2, 4)}`;
  }
}

/**
 * One of the player's own positions, as it went in the game, to step through on the board: the start, the move the player played
 * there, and the other player's best answer when it is known and can be played. Null without a readable game move.
 */
export function gameSteps(fen: string, playedSan: string | undefined, punish: string[] | undefined): { fen: string; uci?: string }[] | null {
  const game = playedSan ? applySan(fen, playedSan) : null;
  if (!game) return null;
  const out: { fen: string; uci?: string }[] = [{ fen }, { fen: game.fen, uci: game.uci }];
  const reply = punish?.[0];
  const after = reply ? applyUci(game.fen, reply) : null;
  if (reply && after) out.push({ fen: after.fen, uci: reply });
  return out;
}

export interface AnswerArrow { orig: string; dest: string; brush: 'green' | 'red' | 'orange' }

const sameSquares = (a: string | undefined, b: string | undefined) => !!a && !!b && a.slice(0, 4) === b.slice(0, 4);
const arrow = (uci: string, brush: AnswerArrow['brush']): AnswerArrow => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
const squareOn = (fen: string, sq: string): string => {
  try {
    const p = new Chess(fen).get(sq as Square);
    return p ? p.color + p.type : '';
  } catch {
    return '?';
  }
};

/**
 * The arrows of an answer, one meaning per colour: green the right move, red the move the player just tried, orange the
 * move the player played in the game. `base` is the position the moves start from, `shown` the one on the board, `ply`
 * how many moves lie between them.
 * - On the base position: all three (a try or a game move that repeats another arrow is drawn once).
 * - One move later (the player's own right move is on the board): the game move, and `better` (the best move, when the
 *   move the player played was good but not the best). Each only when its piece and the square it goes to still stand as
 *   they did. An arrow from an empty square would say nothing.
 * - Later in the line: none.
 */
export function answerArrows(a: { base: string; shown: string; ply: number; right?: string; tried?: string; game?: string; better?: string }): AnswerArrow[] {
  if (a.ply === 0) {
    const out: AnswerArrow[] = [];
    if (a.right) out.push(arrow(a.right, 'green'));
    if (a.tried && !sameSquares(a.tried, a.right)) out.push(arrow(a.tried, 'red'));
    if (a.game && !sameSquares(a.game, a.right) && !sameSquares(a.game, a.tried)) out.push(arrow(a.game, 'orange'));
    return out;
  }
  if (a.ply === 1) {
    const stands = (uci: string) => [uci.slice(0, 2), uci.slice(2, 4)].every((sq) => squareOn(a.base, sq) === squareOn(a.shown, sq));
    const out: AnswerArrow[] = [];
    if (a.better && stands(a.better)) out.push(arrow(a.better, 'green'));
    if (a.game && !sameSquares(a.game, a.better) && stands(a.game)) out.push(arrow(a.game, 'orange'));
    return out;
  }
  return [];
}

/** A move written the short way ("Nf3") played on a position: the position after it and the move as squares. */
export function applySan(fen: string, san: string): { fen: string; uci: string } | null {
  try {
    const c = new Chess(fen);
    const m = c.move(san);
    return { fen: c.fen(), uci: m.from + m.to + (m.promotion ?? '') };
  } catch {
    return null;
  }
}

export interface LineFacts { youTake: string[]; theyTake: string[]; youPromote: string[]; mate: boolean }

/**
 * What happens in a line, as plain facts and nothing more: what each side takes, a pawn that becomes a new piece,
 * and whether the player's last move is checkmate. The line starts with THE PLAYER'S move. A line that cannot be played states nothing.
 */
export function lineFacts(fen: string, line: string[]): LineFacts {
  const out: LineFacts = { youTake: [], theyTake: [], youPromote: [], mate: false };
  try {
    const c = new Chess(fen);
    line.forEach((u, i) => {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
      const mine = i % 2 === 0;
      if (m.captured) (mine ? out.youTake : out.theyTake).push(PIECE_WORDS[m.captured]);
      if (m.promotion && mine) out.youPromote.push(PIECE_WORDS[m.promotion]);
    });
    out.mate = line.length % 2 === 1 && c.isCheckmate();
  } catch {
    return { youTake: [], theyTake: [], youPromote: [], mate: false };
  }
  return out;
}

/** The words for each mode, the same everywhere. */
export const RUSH_MODE_NAME: Record<RushMode, string> = { clock5: '5 minutes', clock3: '3 minutes', noclock: 'No clock' };

/** Best score in one mode (a 5 minute run and a 3 minute run are not the same race, nor is a run from before the new rules). */
export function bestFor(runs: RushRun[], mode: RushMode): number {
  return runs.filter((r) => r.mode === mode && r.start !== undefined).reduce((b, r) => Math.max(b, r.score), 0);
}

/** How hard the puzzles were that a run got to: the rating of the next one. Every run begins under his level of that
 *  day, so this number, not the score, shows him getting better. Null for a run from before the new rules. */
export function reachedRating(run: RushRun): number | null {
  return run.start === undefined ? null : rushRating(run.start, run.score);
}
