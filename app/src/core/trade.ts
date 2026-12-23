// The trade checker: "if they take it, who comes out ahead?", answered by playing the trade out.
//
// The old way looked at one square only (take, take back, take back...). That misses what a trade sets off
// elsewhere: a knight that takes back but was the only thing between a bishop and its queen, a rook lined up
// behind a bishop, a protector that had a second job. So here every capture the trade sets off counts:
//   - taking back on a square where a capture happened,
//   - a capture through a square a piece just left (the pinned knight that takes back opens the line to its queen),
//   - taking a piece whose protector just moved away or was taken,
//   - a capture by a piece that arrived during the trade,
//   - and every answer to a check.
// Each side may stop taking whenever it wants. A capture that has nothing to do with the trade (a piece that
// was already loose somewhere else) is left out: that is a different question, asked on its own.
// Material only: pawn 1, knight 3, bishop 3, rook 5, queen 9. Being checkmated counts as losing MATE.
// The moves come from chess.js's own move generator (the one its public move list uses), so only legal
// moves are ever played: a piece pinned to its king never takes back.
import { Chess, type PieceSymbol, type Square } from 'chess.js';

export type Side = 'w' | 'b';

/** One move of a trade line. `takenOn` is where the captured piece stood (it differs from `to` only en passant). */
export interface TradeMove {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  color: Side;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  takenOn?: Square;
}

/** What one side gets by taking a piece, with best play from both sides afterwards. */
export interface Take {
  /** Net material for the side that takes, in pawns. 1 or more: it comes out ahead. */
  gain: number;
  /** The capture, then what both sides play (it ends where both prefer to stop). */
  line: TradeMove[];
  /** Every way the other side can take back on that square, and how the trade goes then (net for the taker). */
  replies: { move: TradeMove; gain: number; line: TradeMove[] }[];
}

export const MATE = 100;
const MAX_PLY = 24;
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const EP_FLAG = 8; // chess.js 1.4 BITS.EP_CAPTURE

// ---------- chess.js internals (the same generator its public moves() uses) ----------

interface Raw {
  color: Side;
  from: number;
  to: number;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  flags: number;
}
interface Inside {
  _board: ({ type: PieceSymbol; color: Side } | undefined)[];
  _moves(o?: { legal?: boolean }): Raw[];
  _makeMove(m: Raw): void;
  _undoMove(): unknown;
}

function inside(chess: Chess): Inside {
  const c = chess as unknown as Inside;
  if (typeof c._moves !== 'function' || typeof c._makeMove !== 'function' || typeof c._undoMove !== 'function' || !Array.isArray(c._board)) {
    throw new Error('trade: this version of chess.js has no move generator to read (expected chess.js 1.4)');
  }
  return c;
}

/** True when the trade checker can run on this chess.js (trade.test.ts checks it). */
export function tradeCheckerAvailable(): boolean {
  try {
    inside(new Chess());
    return true;
  } catch {
    return false;
  }
}

// ---------- 0x88 squares (chess.js: a8 = 0, h1 = 119) ----------

const name = (i: number): Square => ('abcdefgh'[i & 15] + '87654321'[i >> 4]) as Square;
const index = (s: string): number => (8 - Number(s[1])) * 16 + (s.charCodeAt(0) - 97);
const onBoard = (i: number) => (i & 0x88) === 0;
const takenSquare = (m: Raw): number => (m.flags & EP_FLAG ? m.to + (m.color === 'w' ? 16 : -16) : m.to);

const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33];
const KING = [-17, -16, -15, -1, 1, 15, 16, 17];
const DIAG = [-17, -15, 15, 17];
const STRAIGHT = [-16, -1, 1, 16];
const SLIDES: Partial<Record<PieceSymbol, number[]>> = { b: DIAG, r: STRAIGHT, q: [...DIAG, ...STRAIGHT] };

/** The squares a piece on `sq` attacks (whatever stands there), on the board as it is now. */
function attacksFrom(board: Inside['_board'], sq: number): number[] {
  const p = board[sq];
  if (!p) return [];
  const out: number[] = [];
  if (p.type === 'p') {
    for (const d of p.color === 'w' ? [-17, -15] : [15, 17]) if (onBoard(sq + d)) out.push(sq + d);
  } else if (p.type === 'n' || p.type === 'k') {
    for (const d of p.type === 'n' ? KNIGHT : KING) if (onBoard(sq + d)) out.push(sq + d);
  } else {
    for (const d of SLIDES[p.type] ?? []) {
      for (let t = sq + d; onBoard(t); t += d) {
        out.push(t);
        if (board[t]) break;
      }
    }
  }
  return out;
}

/** The squares of the friendly pieces a piece on `sq` protects. */
function protects(board: Inside['_board'], sq: number): number[] {
  const p = board[sq];
  if (!p) return [];
  return attacksFrom(board, sq).filter((t) => board[t]?.color === p.color);
}

/** The squares strictly between two squares on one line (empty when they are not on a line). */
function between(a: number, b: number): number[] {
  const dr = (b >> 4) - (a >> 4);
  const df = (b & 15) - (a & 15);
  if (dr !== 0 && df !== 0 && Math.abs(dr) !== Math.abs(df)) return [];
  const step = Math.sign(dr) * 16 + Math.sign(df);
  const out: number[] = [];
  for (let t = a + step; t !== b; t += step) out.push(t);
  return out;
}

// ---------- the search ----------

/**
 * What a trade has touched so far, side by side: the captures it sets off are the ones that count.
 * The side that started the trade (the taker) may only go on with what wins the piece itself: taking back on a
 * square where a capture happened, and punishing a piece that took back (a capture through the square it left,
 * or of a piece it was also protecting). The side that owns the piece may also hit back with anything the trade
 * opened up. So "in danger" means the piece itself can be won, not "taking it starts something else".
 */
interface Touched {
  taker: Side;
  /** 'full': the taker may also go on with anything the trade opened up (used to explain the engine). */
  full: boolean;
  landed: number[];                   // squares where captures happened (and answers to check)
  left: Record<Side, number[]>;       // squares each side's pieces left
  unguarded: Record<Side, number[]>;  // squares of pieces that lost a protector through each side's moves
  arrived: Record<Side, number[]>;    // squares each side's pieces arrived on
}
const start = (taker: Side, full = false): Touched => ({ taker, full, landed: [], left: { w: [], b: [] }, unguarded: { w: [], b: [] }, arrived: { w: [], b: [] } });

function setsOff(m: Raw, t: Touched): boolean {
  const at = takenSquare(m);
  if (t.landed.includes(m.to) || t.landed.includes(at)) return true;
  const owner: Side = t.taker === 'w' ? 'b' : 'w';
  const through = (squares: number[]) => !!SLIDES[m.piece] && squares.length > 0 && between(m.from, m.to).some((s) => squares.includes(s));
  if (m.color === t.taker && !t.full) {
    // the taker: only punishing a piece that took back
    return t.unguarded[owner].includes(at) || through(t.left[owner]);
  }
  // the owner (and the taker in full mode): anything the trade opened up
  return t.unguarded.w.includes(at) || t.unguarded.b.includes(at) || through([...t.left.w, ...t.left.b]) || t.arrived[m.color].includes(m.from);
}

function gainOf(m: Raw): number {
  return (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
}

/** Plays a move and works out what it touched. Undo with `c._undoMove()`. */
function play(c: Inside, m: Raw, t: Touched): Touched {
  const at = takenSquare(m);
  const guardedBefore = protects(c._board, m.from);
  const victimGuarded = m.captured ? protects(c._board, at) : [];
  c._makeMove(m);
  const guardedAfter = new Set(protects(c._board, m.to));
  const lost = guardedBefore.filter((s) => !guardedAfter.has(s));
  const s = m.color;
  return {
    taker: t.taker,
    full: t.full,
    landed: [...t.landed, m.to, at],
    left: { ...t.left, [s]: [...t.left[s], m.from] },
    unguarded: { ...t.unguarded, [s]: [...t.unguarded[s], ...lost, ...victimGuarded] },
    arrived: { ...t.arrived, [s]: [...t.arrived[s], m.to] },
  };
}

const order = (a: Raw, b: Raw) => gainOf(b) * 16 - VALUE[b.piece] - (gainOf(a) * 16 - VALUE[a.piece]);

/**
 * The most the side to move can win from here by going on with the trade (it may stop), in pawns, relative to
 * now. In check it must answer the check, and with no answer it is checkmated.
 */
function search(c: Inside, chess: Chess, t: Touched, alpha: number, beta: number, ply: number, pv: Raw[] | null): number {
  if (ply >= MAX_PLY) return 0;
  const check = chess.inCheck();
  const legal = c._moves({ legal: true }).filter((m) => m.captured !== 'k');
  let moves: Raw[];
  let best: number;
  if (check) {
    if (!legal.length) return -MATE;
    moves = legal;
    best = -Infinity;
  } else {
    moves = legal.filter((m) => (m.captured || m.promotion) && setsOff(m, t));
    best = 0; // stop here
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }
  moves.sort(order);
  for (const m of moves) {
    const g = gainOf(m);
    const next = play(c, m, t);
    const childPv: Raw[] | null = pv ? [] : null;
    const score = g - search(c, chess, next, g - beta, g - alpha, ply + 1, childPv);
    c._undoMove();
    if (score > best) {
      best = score;
      if (pv) {
        pv.length = 0;
        pv.push(m, ...(childPv ?? []));
      }
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

const toTradeMove = (m: Raw): TradeMove => {
  const out: TradeMove = { from: name(m.from), to: name(m.to), piece: m.piece, color: m.color };
  if (m.captured) {
    out.captured = m.captured;
    out.takenOn = name(takenSquare(m));
  }
  if (m.promotion) out.promotion = m.promotion;
  return out;
};

// ---------- positions ----------

/**
 * The position with `side` to move. When the other side is to move, it "passes": same pieces, en passant
 * cleared (it belongs to the side that was to move). Null when the FEN does not load.
 */
export function worldFor(fen: string, side: Side): Chess | null {
  const f = fen.split(' ');
  let text = fen;
  if (f[1] !== side) {
    text = [f[0], side, f[2] ?? '-', '-', f[4] ?? '0', f[5] ?? '1'].join(' ');
  }
  try {
    return new Chess(text, { skipValidation: true });
  } catch {
    return null;
  }
}

/** The side of the piece on a square, or null. */
export function sideOn(fen: string, square: string): Side | null {
  const chess = worldFor(fen, fen.split(' ')[1] === 'b' ? 'b' : 'w');
  if (!chess) return null;
  return inside(chess)._board[index(square)]?.color ?? null;
}

// ---------- questions ----------

/**
 * What `side` gets by taking the piece on `square` with its best legal capture, if it were its move, and how
 * the trade goes. Null when it has no legal capture of that piece (or the piece is a king).
 */
export function bestTake(fen: string, square: string, side: Side, full = false): Take | null {
  const chess = worldFor(fen, side);
  if (!chess) return null;
  const c = inside(chess);
  const target = index(square);
  const victim = c._board[target];
  if (!victim || victim.color === side || victim.type === 'k') return null;
  const firsts = c._moves({ legal: true }).filter((m) => m.captured && takenSquare(m) === target);
  if (!firsts.length) return null;
  let best: Take | null = null;
  for (const m of firsts.sort(order)) {
    const g = gainOf(m);
    const t1 = play(c, m, start(side, full));
    // how the trade goes with best play
    const pv: Raw[] = [];
    const net = g - search(c, chess, t1, -Infinity, Infinity, 1, pv);
    // and each way to take back on that square
    const replies: Take['replies'] = [];
    for (const r of c._moves({ legal: true }).filter((x) => x.captured && x.to === m.to)) {
      const rg = gainOf(r);
      const t2 = play(c, r, t1);
      const rpv: Raw[] = [];
      const after = rg - search(c, chess, t2, -Infinity, Infinity, 2, rpv);
      c._undoMove();
      replies.push({ move: toTradeMove(r), gain: g - after, line: [toTradeMove(m), toTradeMove(r), ...rpv.map(toTradeMove)] });
    }
    c._undoMove();
    if (!best || net > best.gain) {
      best = { gain: net, line: [toTradeMove(m), ...pv.map(toTradeMove)], replies };
    }
  }
  return best;
}

/** Net material for the side to move if it plays this capture (uci) and the trade goes on with best play. */
export function captureGain(fen: string, uci: string): number {
  const chess = worldFor(fen, fen.split(' ')[1] === 'b' ? 'b' : 'w');
  if (!chess) return 0;
  const c = inside(chess);
  const from = index(uci.slice(0, 2));
  const to = index(uci.slice(2, 4));
  const promo = uci.length > 4 ? uci[4] : undefined;
  const m = c._moves({ legal: true }).find((x) => x.from === from && x.to === to && (!x.promotion || x.promotion === promo));
  if (!m || !(m.captured || m.promotion)) return 0;
  const g = gainOf(m);
  const t1 = play(c, m, start(m.color));
  const net = g - search(c, chess, t1, -Infinity, Infinity, 1, null);
  c._undoMove();
  return net;
}

/** Every capture of the side to move that comes out ahead by at least `min` pawns, with its net gain. */
export function winningTakes(fen: string, min = 1): { uci: string; gain: number }[] {
  const chess = worldFor(fen, fen.split(' ')[1] === 'b' ? 'b' : 'w');
  if (!chess) return [];
  const c = inside(chess);
  const out: { uci: string; gain: number }[] = [];
  for (const m of c._moves({ legal: true })) {
    if (!m.captured || m.captured === 'k') continue;
    const g = gainOf(m);
    const t1 = play(c, m, start(m.color));
    const net = g - search(c, chess, t1, -Infinity, Infinity, 1, null);
    c._undoMove();
    if (net >= min) out.push({ uci: name(m.from) + name(m.to) + (m.promotion ?? ''), gain: net });
  }
  return out;
}

/**
 * Is the piece on `square` tied to its square: if it left (for `to`, or just left when `to` is not given), could
 * the other side take something that stood behind it and come out ahead? A piece pinned to its king counts too.
 * Returns the piece behind it and the piece that pins it; null when it is free to move.
 */
export function pinOf(fen: string, square: string, to?: string): { behind: Square; by: Square; king: boolean } | null {
  // it works on made-up positions (the piece taken off its square): one that chess.js cannot play counts as no pin
  try {
    return findPin(fen, square, to);
  } catch {
    return null;
  }
}

function findPin(fen: string, square: string, to?: string): { behind: Square; by: Square; king: boolean } | null {
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const base = worldFor(fen, turn);
  if (!base) return null;
  const board = inside(base)._board;
  const at = index(square);
  const me = board[at];
  if (!me || me.type === 'k') return null;
  const them: Side = me.color === 'w' ? 'b' : 'w';
  const dest = to ? index(to) : -1;
  let found: { behind: Square; by: Square; king: boolean; gain: number } | null = null;
  for (const d of [...DIAG, ...STRAIGHT]) {
    // the first piece on each side of it along this line
    let a = at + d;
    while (onBoard(a) && !board[a]) a += d;
    let b = at - d;
    while (onBoard(b) && !board[b]) b -= d;
    if (!onBoard(a) || !onBoard(b)) continue;
    for (const [pinner, behind, step] of [[a, b, d], [b, a, -d]] as const) {
      const z = board[pinner];
      const y = board[behind];
      if (!z || !y || z.color !== them || y.color !== me.color) continue;
      const slides = SLIDES[z.type];
      if (!slides || !slides.includes(-step)) continue;
      // moving along the same line keeps the line closed
      if (dest >= 0 && (between(pinner, behind).includes(dest) || dest === pinner)) continue;
      if (y.type === 'k') {
        found = { behind: name(behind), by: name(pinner), king: true, gain: MATE };
        continue;
      }
      // the piece leaves: does the other side then win something by taking what stood behind it?
      const text = boardAfterLeaving(fen, at, dest, them);
      if (!text) continue;
      const take = bestTakeBy(text, behind, pinner, them, at);
      if (take !== null && take >= 1 && (!found || take > found.gain)) {
        found = { behind: name(behind), by: name(pinner), king: false, gain: take };
      }
    }
  }
  return found ? { behind: found.behind, by: found.by, king: found.king } : null;
}

/** The FEN after the piece on `from` leaves (to `dest`, or off the board), with `side` to move. */
function boardAfterLeaving(fen: string, from: number, dest: number, side: Side): string | null {
  const chess = worldFor(fen, side);
  if (!chess) return null;
  const sq = name(from);
  const piece = chess.get(sq);
  if (!piece) return null;
  chess.remove(sq);
  if (dest >= 0) {
    chess.remove(name(dest));
    // a pawn that takes on the last row becomes a queen (a pawn may never stand there)
    const lastRow = (dest >> 4) === (piece.color === 'w' ? 0 : 7);
    chess.put(piece.type === 'p' && lastRow ? { type: 'q', color: piece.color } : piece, name(dest));
  }
  const f = chess.fen().split(' ');
  return [f[0], side, f[2], '-', f[4], f[5]].join(' ');
}

/** Net for `side` of taking on `target` with the piece on `by` (the line through `left` is open). Null when it cannot. */
function bestTakeBy(fen: string, target: number, by: number, side: Side, left: number): number | null {
  const chess = worldFor(fen, side);
  if (!chess) return null;
  const c = inside(chess);
  const m = c._moves({ legal: true }).find((x) => x.from === by && takenSquare(x) === target && x.captured);
  if (!m) return null;
  const g = gainOf(m);
  const t0 = start(side);
  t0.left[side === 'w' ? 'b' : 'w'] = [left];
  const t1 = play(c, m, t0);
  const net = g - search(c, chess, t1, -Infinity, Infinity, 1, null);
  c._undoMove();
  return net;
}

export const pieceValue = (p: PieceSymbol): number => VALUE[p];
