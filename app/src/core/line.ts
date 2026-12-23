// "Where does this line lead?" Plays an engine line forward on the board and finds the first big event in it: one
// side ends up with more material once the takes are over, or a pawn becomes a new piece. Every sentence of the app that
// says what a line wins stands on this. A forced mate is read from
// the engine's score, not from here. Nothing here guesses: a line that stops in the middle of a trade says nothing.
import type { Move, PieceSymbol } from 'chess.js';
import { load, playUci, valueOf, winningCaptures } from './board';

export type Side = 'w' | 'b';
export const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

/** Half-moves in which the event must start (the brief: "at most about 8 half-moves"). */
export const WINDOW = 8;
/** Half-moves past the window that a trade already under way may take to finish. */
const FINISH = 6;

export interface Settled {
  kind: 'material' | 'promote';
  /** The side that comes out ahead. */
  winner: Side;
  /** What the winner is ahead by when the line settles, in pawns, compared with the start of the line. */
  net: number;
  /** Per piece: how many more of the loser's pieces the winner took than it lost (above 0), or fewer (below 0). */
  pieces: Partial<Record<PieceSymbol, number>>;
  /** The half-move after which the line settled (0 = the first move of the line). */
  at: number;
  /** The moves of the line up to there. */
  moves: Move[];
}

/** Material of white minus black, in pawns (kings are not counted). */
export function balance(fen: string): number {
  const c = load(fen);
  if (!c) return 0;
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k') s += (p.color === 'w' ? 1 : -1) * valueOf(p.type);
  return s;
}

const loud = (m: Move | undefined): boolean => !!m && (!!m.captured || !!m.promotion);
/** A check in the line: the other side must answer it first, so a take-back can still come after it (an in-between check). */
const checks = (m: Move | undefined): boolean => !!m && /[+#]/.test(m.san);

/** How much of a line is played to see what it wins within this window. */
export const lineLength = (window: number): number => window + FINISH;

/** The moves of a line, as far as they can be played. */
export function playLine(fen: string, ucis: readonly string[], max: number): Move[] {
  const c = load(fen);
  const moves: Move[] = [];
  for (const u of c ? ucis.slice(0, max) : []) {
    const m = playUci(c!, u);
    if (!m) break;
    moves.push(m);
  }
  return moves;
}

/** A point of a line where the takes are over: `net` is what White is ahead by there, in pawns, against the start. */
interface Quiet { at: number; net: number }

/**
 * The points of a line where the takes are over: the side to move is not in check, the line's next move is not a take, a
 * promotion or a check, and, where the line ends, the side to move has no take that wins material (core/trade.ts).
 * A check counts because it delays a take-back: in ...Nxc3 Qf3+ Ke8 Qxc3 the knight is taken back after the check,
 * so nothing is won ("they threaten ...Nxc3, which would win a knight" would be false).
 * An exchange must begin within `window` half-moves; one that begins later belongs to another story.
 */
function quietPoints(moves: readonly Move[], window: number): Quiet[] {
  const out: Quiet[] = [];
  let net = 0;
  // where the exchange being counted began; -1 while nothing has been taken since the last quiet point
  let began = -1;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const gain = (m.captured ? valueOf(m.captured) : 0) + (m.promotion ? valueOf(m.promotion) - valueOf('p') : 0);
    net += m.color === 'w' ? gain : -gain;
    if (began < 0 && loud(m)) began = i;
    if (m.san.endsWith('#')) break; // a mate is the engine score's business
    const next = moves[i + 1];
    if (began < 0 || checks(m) || loud(next) || checks(next) || (!next && winningCaptures(m.after).length > 0)) continue;
    if (began >= window) break;
    out.push({ at: i, net });
    began = -1;
  }
  return out;
}

function settledAt(moves: readonly Move[], { at, net }: Quiet): Settled {
  const winner: Side = net > 0 ? 'w' : 'b';
  const done = moves.slice(0, at + 1);
  return { kind: survivingPromotion(done, winner) ? 'promote' : 'material', winner, net: Math.abs(net), pieces: ledger(done, winner), at, moves: done };
}

/** The first settled change of material in a line, or null. The event must start within WINDOW half-moves. */
export function settleLine(fen: string, ucis: string[], window = WINDOW): Settled | null {
  const moves = playLine(fen, ucis, lineLength(window));
  const hit = quietPoints(moves, window).find((q) => Math.abs(q.net) >= 1);
  return hit ? settledAt(moves, hit) : null;
}

/** What one side wins in a line, for a sentence that names it and then tells the moves that win it. */
export interface Win extends Settled {
  /** What it wins on top of that, further on in the same line, when that is worth two pawns or more. */
  later?: Pick<Settled, 'kind' | 'net' | 'pieces'>;
}

/**
 * What `winner` wins in a line that has been played (`playLine`, `lineLength(window)` moves of it): the first point where
 * the takes are over, it is ahead, and what it won stays won (a pawn given back later does not matter). `from`: the
 * half-move of the take that matters, when the first one is not it.
 */
export function winOf(moves: readonly Move[], winner: Side, from = 0, window = WINDOW): Win | null {
  const sign = winner === 'w' ? 1 : -1;
  const points = quietPoints(moves, window);
  const hit = points.find((q, k) => q.at >= from && sign * q.net >= 1 && points.slice(k + 1).every((x) => sign * x.net >= Math.max(1, sign * q.net - 1)));
  if (!hit) return null;
  const win = settledAt(moves, hit);
  const end = settledAt(moves, points[points.length - 1]);
  if (end.net - win.net < 2) return win;
  const pieces: Settled['pieces'] = {};
  for (const p of new Set([...Object.keys(end.pieces), ...Object.keys(win.pieces)]) as Set<PieceSymbol>) {
    const n = (end.pieces[p] ?? 0) - (win.pieces[p] ?? 0);
    if (n) pieces[p] = n;
  }
  const queen = win.kind !== 'promote' && survivingPromotion(end.moves, winner)?.promotion === 'q';
  return { ...win, later: { kind: queen ? 'promote' : 'material', net: end.net - win.net, pieces } };
}

/** What was won and what was given for it. A bishop for a knight is no difference: both are worth the same. */
export function swap(pieces: Settled['pieces']): { won: PieceSymbol[]; given: PieceSymbol[] } {
  const p = { ...pieces };
  const [b, n] = [p.b ?? 0, p.n ?? 0];
  if (b * n < 0) {
    const same = Math.min(Math.abs(b), Math.abs(n));
    p.b = b - Math.sign(b) * same;
    p.n = n - Math.sign(n) * same;
  }
  const list = (sign: 1 | -1) => (['q', 'r', 'b', 'n', 'p'] as const).flatMap((t) => Array<PieceSymbol>(Math.max(0, sign * (p[t] ?? 0))).fill(t));
  return { won: list(1), given: list(-1) };
}

/**
 * The winner's promotion whose new piece is still on the board at the end of `moves`, or undefined. The piece is
 * followed as it moves; a new queen taken (where it was made or after it moved) is no new queen (after
 * d8=Q+ Rxd8 Rxd8+ White has won a rook for a pawn, not made a queen).
 */
export function survivingPromotion(moves: readonly Move[], winner: Side): Move | undefined {
  return moves.find((p, k) => {
    if (!p.promotion || p.color !== winner) return false;
    let sq: string = p.to;
    for (const x of moves.slice(k + 1)) {
      if (x.color === winner && x.from === sq) sq = x.to;
      else if (x.color !== winner && x.to === sq && x.captured) return false;
    }
    return true;
  });
}

/** Per piece, what the winner took minus what it lost (a promotion is not counted as a take). */
function ledger(moves: Move[], winner: Side): Partial<Record<PieceSymbol, number>> {
  const out: Partial<Record<PieceSymbol, number>> = {};
  for (const m of moves) {
    if (!m.captured) continue;
    const sign = m.color === winner ? 1 : -1;
    out[m.captured] = (out[m.captured] ?? 0) + sign;
  }
  for (const k of Object.keys(out) as PieceSymbol[]) if (!out[k]) delete out[k];
  return out;
}
