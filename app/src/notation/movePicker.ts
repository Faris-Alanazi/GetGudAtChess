// Play the move: which position and move come next. The moves he really played in his games (natural moves, from the
// openings he plays), leaning on his weak squares (skill.ts) and his slowest pieces, with about 40% drawn without
// leaning, for variety. Pure, with a random source (movePicker.test.ts).
// No position and no move twice within 20 prompts, never more than 2 in a row with the same kind of piece, and no
// position with only one legal move.
import { Chess } from 'chess.js';
import type { Color } from '../contracts/types';
import { pickMove, randomPosition, type PickedMove } from './moves';
import { draw } from './picker';
import { blackShare, median, WEIGHT } from './skill';
import { pieceTotals } from './stats';
import { outcomeOf } from './timing';
import type { NotationAnswer, PieceName } from './types';
import { pieceOf } from './words';

/** No position and no move comes back within this many prompts. */
export const MOVE_NO_REPEAT = 20;
/** At most this many prompts in a row move the same kind of piece. */
export const SAME_PIECE_MAX = 2;
/** This share of the prompts is drawn without leaning on his weak spots. */
export const UNTARGETED = 0.4;
/** The first half-moves of a game are skipped: every game looks alike there. */
const SKIP_PLIES = 6;
/** A piece's need counts once it has this many answers. */
const PIECE_MIN_N = 3;

export interface MoveCandidate extends PickedMove {
  /** The position before the move. */
  fen: string;
  piece: PieceName;
  /** The side that plays it. */
  side: Color;
}

/** Every move of one game from its 7th half-move on, with the position before it; none for a game that will not load. */
export function gameMoves(pgn: string): MoveCandidate[] {
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    return c.history({ verbose: true }).slice(SKIP_PLIES).map((m) => ({
      fen: m.before,
      san: m.san,
      from: m.from,
      to: m.to,
      ...(m.promotion ? { promotion: m.promotion as PickedMove['promotion'] } : {}),
      piece: pieceOf(m.san),
      side: m.color === 'w' ? 'white' : 'black',
    }));
  } catch {
    return [];
  }
}

/** The moves of up to `games` of his games, drawn at random; `movesOf` gives a game's moves (the page keeps them). */
export function samplePool(pgns: string[], movesOf: (pgn: string) => MoveCandidate[], games: number, rnd: () => number): MoveCandidate[] {
  if (pgns.length <= games) return pgns.flatMap(movesOf);
  const picked = new Set<number>();
  while (picked.size < games) picked.add(Math.min(pgns.length - 1, Math.floor(rnd() * pgns.length)));
  return [...picked].flatMap((i) => movesOf(pgns[i]));
}

/** The position without the move counters: the same position reached at another move number is the same. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export interface RecentMove { fen: string; san: string; piece: PieceName }
/** targeted: drawn leaning on his weak spots; untargeted: drawn evenly among his moves; any: a random legal move
 *  (without games). */
export type MoveReason = 'targeted' | 'untargeted' | 'any';
export interface MovePrompt { fen: string; move: PickedMove; piece: PieceName; side: Color; reason: MoveReason }

/** What he needs to practise: a square's weakness on this side (skill.ts weakness) and a piece's (pieceNeeds). */
export interface MoveNeeds { square: (sq: string) => number; piece: (p: PieceName) => number }
export const NO_NEEDS: MoveNeeds = { square: () => 0, piece: () => 0 };

const legalCount = (fen: string) => {
  try { return new Chess(fen).moves().length; } catch { return 0; }
};

/** The rules every prompt keeps, from the prompts before it. */
function allowed(recent: RecentMove[]) {
  const last = recent.slice(-MOVE_NO_REPEAT);
  const fens = new Set(last.map((r) => positionKey(r.fen)));
  const sans = new Set(last.map((r) => r.san));
  const tail = recent.slice(-SAME_PIECE_MAX);
  const tired = tail.length === SAME_PIECE_MAX && tail.every((r) => r.piece === tail[0].piece) ? tail[0].piece : null;
  return (fen: string, san: string, piece: PieceName) => !fens.has(positionKey(fen)) && !sans.has(san) && piece !== tired;
}

/** The next prompt from his moves, or null when none is left (no games, or all of them against the rules). */
export function pickMoveTarget({ pool, side, recent, needs = NO_NEEDS, rnd }: {
  pool: MoveCandidate[];
  side: Color;
  recent: RecentMove[];
  needs?: MoveNeeds;
  rnd: () => number;
}): MovePrompt | null {
  const ok = allowed(recent);
  let options = pool.filter((c) => c.side === side && ok(c.fen, c.san, c.piece));
  const targeted = rnd() >= UNTARGETED;
  const weight = targeted
    ? (c: MoveCandidate) => 1 + needs.square(c.from) + needs.square(c.to) + needs.piece(c.piece)
    : () => 1;
  while (options.length) {
    const c = draw(options, weight, rnd);
    if (legalCount(c.fen) >= 2) {
      const move: PickedMove = { san: c.san, from: c.from, to: c.to, ...(c.promotion ? { promotion: c.promotion } : {}) };
      return { fen: c.fen, move, piece: c.piece, side, reason: targeted ? 'targeted' : 'untargeted' };
    }
    const key = positionKey(c.fen);
    options = options.filter((o) => positionKey(o.fen) !== key);
  }
  return null;
}

/** Without usable games: a random legal move in a position from the games (or from random moves), keeping the rules
 *  when it can. */
export function anyMove(pgns: string[], side: Color, recent: RecentMove[], rnd: () => number): MovePrompt {
  const ok = allowed(recent);
  let fallback: MovePrompt | null = null;
  for (let t = 0; t < 60; t++) {
    const fen = randomPosition(pgns, side, rnd);
    if (legalCount(fen) < 2) continue;
    const move = pickMove(fen, rnd);
    const prompt: MovePrompt = { fen, move, piece: pieceOf(move.san), side, reason: 'any' };
    if (ok(fen, move.san, prompt.piece)) return prompt;
    fallback ??= prompt;
  }
  if (fallback) return fallback;
  const fen = randomPosition(pgns, side, rnd);
  const move = pickMove(fen, rnd);
  return { fen, move, piece: pieceOf(move.san), side, reason: 'any' };
}

/** How much each kind of piece needs practice on this side: slower than his median piece time (as the squares: 3 for
 *  twice as slow), plus its share of misses above his overall share. 0 for a piece with under 3 answers. */
export function pieceNeeds(answers: NotationAnswer[], side: Color): (p: PieceName) => number {
  const rows = pieceTotals(answers.filter((a) => a.side === side)).filter((r) => r.n >= PIECE_MIN_N);
  const mid = median(rows.flatMap((r) => (r.avgMs == null ? [] : [r.avgMs])));
  const n = rows.reduce((t, r) => t + r.n, 0), misses = rows.reduce((t, r) => t + r.misses, 0);
  const overall = n ? misses / n : 0;
  const need = new Map(rows.map((r) => {
    const slow = mid && r.avgMs != null ? Math.min(2, Math.max(0, r.avgMs / mid - 1)) : 0;
    const miss = Math.min(4, Math.max(0, r.misses / r.n - overall) / Math.max(overall, 0.05));
    return [r.piece, WEIGHT.speed * slow + WEIGHT.miss * miss] as const;
  }));
  return (p) => need.get(p) ?? 0;
}

/** Both: the share of prompts for Black in Play the move, from the last 50 answers of each side: the average time of
 *  the right ones times one plus three times the share of misses (skill.ts blackShare). Even until each side has 10. */
export function moveBlackShare(answers: NotationAnswer[]): number {
  const level = (side: Color) => {
    const list = answers.filter((a) => a.mode === 'move' && a.side === side && outcomeOf(a) !== 'timeout').slice(-50);
    const right = list.filter((a) => a.ok);
    if (list.length < 10 || !right.length) return null;
    const avg = right.reduce((t, a) => t + a.ms, 0) / right.length;
    return avg * (1 + 3 * (1 - right.length / list.length));
  };
  return blackShare(level('white'), level('black'));
}
