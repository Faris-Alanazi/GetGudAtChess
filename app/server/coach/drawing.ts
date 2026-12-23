// The coach draws what it names. After a sentence passes the check, this works out its drawing from
// the same mentions the check read: an arrow for each named move that is legal in the position shown
// (or in the line shown), a yellow square for each square or piece-on-square. Colours come from the
// facts gathered in the session, never from the model. Anything that cannot be drawn safely is left out.
import { Chess, type Square } from 'chess.js';
import type { GameAnalysis, PieceRole } from '../../src/contracts/types';
import { DRILL_ACCEPT_WITHIN, MISTAKE_LOSS } from '../../src/contracts/config';
import { nullMoveFen } from '../../src/core/board';
import type { Brush, SentenceDraw } from '../../src/coach/protocol';
import { findMentions, normSan, playLine, playMove, validFen, type Mention } from './check';

// ---------- facts about moves: which are good, which are bad or dangerous ----------

/** good: the engine's best move or as good. bad: a move that loses (10 points or more). threat: a threat or a punishing move. */
export type MoveMark = 'good' | 'bad' | 'threat';
/** Marks by position (first four FEN fields) and SAN. */
export type MarkBook = Record<string, Record<string, MoveMark>>;

export const posKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

const MAX_POSITIONS = 400;

/** Records a fact about a move. A danger mark is never overwritten by "good". */
export function addMark(book: MarkBook, fen: string, san: string, mark: MoveMark): void {
  if (!fen || !san) return;
  const k = posKey(fen);
  const row = (book[k] ??= {});
  const s = normSan(san);
  if (row[s] && row[s] !== 'good' && mark === 'good') return;
  row[s] = mark;
  const keys = Object.keys(book);
  if (keys.length > MAX_POSITIONS) delete book[keys[0]];
}

export function markOf(books: MarkBook[], fen: string, san: string): MoveMark | undefined {
  const k = posKey(fen);
  const s = normSan(san);
  let found: MoveMark | undefined;
  for (const b of books) {
    const m = b[k]?.[s];
    if (m && (!found || found === 'good')) found = m;
  }
  return found;
}

/** The marks that follow from a game's saved analysis. */
export function marksFromAnalysis(a: GameAnalysis | undefined): MarkBook {
  const book: MarkBook = {};
  if (!a) return book;
  for (const r of a.moves) {
    if (r.bestSan) addMark(book, r.fenBefore, r.bestSan, 'good');
    const top = r.lines?.[0]?.win;
    for (const l of r.lines ?? []) if (top !== undefined && l.win >= top - DRILL_ACCEPT_WITHIN) addMark(book, r.fenBefore, l.san, 'good');
    if (r.loss >= MISTAKE_LOSS) {
      addMark(book, r.fenBefore, r.san, 'bad');
      if (r.refutation?.length) markPunishingLine(book, r.fenAfter, r.refutation);
    } else if (r.isPlayer && r.loss < 2) {
      addMark(book, r.fenBefore, r.san, 'good');
    }
  }
  return book;
}

/** The punisher's moves in a punishing line (the 1st, 3rd, ... moves) are threats. */
export function markPunishingLine(book: MarkBook, fen: string, line: string[]): void {
  const r = playLine(fen, line.slice(0, 8));
  const moves = r.ok ? r.moves : [];
  moves.forEach((m, i) => {
    if (i % 2 === 0) addMark(book, m.fenBefore, m.san, 'threat');
  });
}

// ---------- reading one sentence into a drawing ----------

export interface DrawPosition {
  fen: string;
  /** The game move this position is after, when it is a position of the game. */
  ply?: number;
  /** The move that led to this position (so "you played knight to d5" can be drawn on the board after it). */
  cameFrom?: { from: string; to: string; san: string; fenBefore: string };
}

export interface DrawContext {
  /** The positions the sentence may be about; the first is the board shown. */
  positions: DrawPosition[];
  /** Fact lookup for a move played in a position. */
  mark: (fen: string, san: string) => MoveMark | undefined;
  /** The player's colour; moves of the other side are the opponent's. In a loose position: the side to move on the board shown. */
  him?: 'w' | 'b';
}

interface Resolved { from: string; to: string; san: string; mover: 'w' | 'b'; fenPlayed: string }
type Resolution =
  /** played: the move that led to the board shown (already made), not a move still to be made */
  | { status: 'direct' | 'flipped'; move: Resolved; played?: boolean }
  | { status: 'ambiguous'; square: string }
  | { status: 'none' };

const ROLE_OF: Record<string, PieceRole> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const LETTER_ROLE: Record<string, PieceRole> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const side = (fen: string): 'w' | 'b' => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

function legalMoves(fen: string) {
  try {
    return new Chess(fen).moves({ verbose: true });
  } catch {
    return [];
  }
}

/** Finds the one move a mention names in one position (not counting the flipped side). */
function resolveIn(fen: string, m: Mention): Resolution {
  if (m.kind === 'san') {
    const p = playMove(fen, m.text);
    return p ? { status: 'direct', move: { from: p.from, to: p.to, san: p.san, mover: side(fen), fenPlayed: fen } } : { status: 'none' };
  }
  if (m.kind === 'castle') {
    const mv = legalMoves(fen).find((x) => x.flags.includes(m.side === 'short' ? 'k' : 'q'));
    return mv ? { status: 'direct', move: { from: mv.from, to: mv.to, san: mv.san, mover: side(fen), fenPlayed: fen } } : { status: 'none' };
  }
  if (m.kind === 'spoken') {
    const hits = legalMoves(fen).filter((x) => x.to === m.to
      && (!m.role || ROLE_OF[x.piece] === m.role)
      && (!m.from || x.from === m.from)
      && (!m.capture || !!x.captured));
    const pairs = new Map(hits.map((x) => [`${x.from}${x.to}`, x]));
    if (pairs.size === 1) {
      const x = [...pairs.values()][0];
      return { status: 'direct', move: { from: x.from, to: x.to, san: x.san, mover: side(fen), fenPlayed: fen } };
    }
    if (pairs.size > 1) return { status: 'ambiguous', square: m.to };
  }
  return { status: 'none' };
}

function matchesCameFrom(pos: DrawPosition, m: Mention): Resolved | null {
  const c = pos.cameFrom;
  if (!c) return null;
  const mover = side(c.fenBefore);
  const move = { from: c.from, to: c.to, san: c.san, mover, fenPlayed: c.fenBefore };
  if (m.kind === 'san') return normSan(m.text) === normSan(c.san) ? move : null;
  if (m.kind === 'castle') return normSan(c.san) === (m.side === 'short' ? 'O-O' : 'O-O-O') ? move : null;
  if (m.kind === 'spoken') {
    if (c.to !== m.to || (m.from && m.from !== c.from)) return null;
    if (m.capture && !c.san.includes('x')) return null;
    const role = LETTER_ROLE[c.san[0]] ?? 'pawn';
    if (c.san.startsWith('O-O') || (m.role && m.role !== role)) return null;
    return move;
  }
  return null;
}

function resolve(pos: DrawPosition, m: Mention): Resolution {
  // "you played knight to e5" on the board right after it: the move just played, not a capture of it
  const came = matchesCameFrom(pos, m);
  if (came) return { status: 'direct', move: came, played: true };
  const direct = resolveIn(pos.fen, m);
  if (direct.status === 'direct') return direct;
  if (direct.status === 'ambiguous') return direct;
  const flip = nullMoveFen(pos.fen);
  if (flip) {
    const f = resolveIn(flip, m);
    if (f.status === 'direct') return { status: 'flipped', move: f.move };
  }
  return { status: 'none' };
}

const SCORE: Record<Resolution['status'], number> = { direct: 2, flipped: 1, ambiguous: 1, none: 0 };

function colourOf(ctx: DrawContext, mv: Resolved, him: 'w' | 'b' | undefined): Brush {
  const mark = ctx.mark(mv.fenPlayed, mv.san);
  if (him && mv.mover !== him) return mark ? 'red' : 'blue';
  if (mark === 'good') return 'green';
  return mark ? 'red' : 'blue';
}

const SQUARE_WORD_RE = /\b([a-h][1-8])\b/g;

/** The drawing for one sentence, or undefined when nothing can be drawn safely. */
export function drawingFor(sentence: string, ctx: DrawContext): SentenceDraw | undefined {
  const positions = ctx.positions.filter((p) => validFen(p.fen));
  if (!positions.length) return undefined;
  const mentions = findMentions(sentence);
  const moveMentions = mentions.filter((m) => m.kind !== 'placement');

  // the position that explains most of the named moves (the board shown wins a tie)
  let best = 0;
  let bestScore = -1;
  let table: Resolution[] = [];
  positions.forEach((p, i) => {
    const rs = moveMentions.map((m) => resolve(p, m));
    const score = rs.reduce((s, r) => s + SCORE[r.status], 0);
    if (score > bestScore) {
      best = i;
      bestScore = score;
      table = rs;
    }
  });
  const pos = positions[best];
  const him = ctx.him ?? side(positions[0].fen);

  const arrows: SentenceDraw['arrows'] = [];
  const squares: SentenceDraw['squares'] = [];
  const used = new Set<string>();
  const addSquare = (sq: string, color: Brush) => {
    if (used.has(sq) || squares.length >= 8) return;
    used.add(sq);
    squares.push({ square: sq, color });
  };

  // A move found only by passing the turn ("if it were their move") is drawn only when nothing in the sentence
  // is played on the board as it is: "you play A, then B" must not draw B on the board before A.
  const anyDirect = table.some((r) => r.status === 'direct');
  table.forEach((r) => {
    if (r.status === 'flipped' && anyDirect) return;
    if (r.status === 'direct' || r.status === 'flipped') {
      const mv = r.move;
      if (r.played) {
        // the move is already on the board: an arrow would start on the empty square the piece left.
        // The piece is pointed at instead (the board itself shows where it came from).
        addSquare(mv.to, colourOf(ctx, mv, him));
        return;
      }
      if (arrows.some((a) => a.from === mv.from && a.to === mv.to) || arrows.length >= 8) return;
      arrows.push({ from: mv.from, to: mv.to, color: colourOf(ctx, mv, him) });
      used.add(mv.from);
      used.add(mv.to);
    }
  });
  table.forEach((r) => {
    if (r.status === 'ambiguous') addSquare(r.square, 'yellow');
  });

  let board: Chess | null = null;
  try {
    board = new Chess(pos.fen);
  } catch {
    board = null;
  }
  for (const m of mentions) {
    if (m.kind !== 'placement' || !board) continue;
    const p = board.get(m.square as Square);
    if (p && ROLE_OF[p.type] === m.role) addSquare(m.square, 'yellow');
  }
  // squares named on their own ("look at f7"), not inside a move or placement already read
  const spans = mentions.map((m) => [m.index, m.index + m.text.length] as const);
  for (const x of sentence.matchAll(SQUARE_WORD_RE)) {
    const at = x.index ?? 0;
    if (spans.some(([a, b]) => at >= a && at < b)) continue;
    addSquare(x[1], 'yellow');
  }

  if (!arrows.length && !squares.length) return undefined;
  return { arrows, squares, fens: [pos.fen], ...(pos.ply !== undefined ? { ply: pos.ply } : {}) };
}
