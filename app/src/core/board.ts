import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { PieceRole } from '../contracts/types';
import { PIECE_VALUE } from '../contracts/config';
import { captureGain, winningTakes } from './trade';

export const ROLE: Record<PieceSymbol, PieceRole> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};
export const valueOf = (p: PieceSymbol): number => PIECE_VALUE[ROLE[p]];

export function load(fen: string): Chess | null {
  try { return new Chess(fen); } catch { return null; }
}

export function splitUci(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

export function moveToUci(m: { from: string; to: string; promotion?: string }): string {
  return m.from + m.to + (m.promotion ?? '');
}

/** Play a uci move on a board; returns the move or null when illegal. */
export function playUci(chess: Chess, uci: string): Move | null {
  try { return chess.move(splitUci(uci)); } catch { return null; }
}

/** A legal move as the move generator lists it: squares, the piece, and what it takes or becomes. */
export interface LegalMove {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
}

interface RawMove { from: number; to: number; piece: PieceSymbol; captured?: PieceSymbol; promotion?: PieceSymbol }
type WithGenerator = { _moves?: (o?: { legal?: boolean }) => RawMove[] };

/** A square of chess.js's internal board (0x88: a8 = 0, h1 = 119) in normal names. */
const squareName = (i: number): Square => ('abcdefgh'[i & 0xf] + '87654321'[i >> 4]) as Square;

/**
 * Every legal move, in the order chess.js lists them.
 * chess.js's `moves({ verbose: true })` builds a full Move for each one: its notation (which lists all legal
 * moves again) and two FEN strings. That made counting exchanges take about a second per game. This reads
 * the same list from chess.js's own move generator, which is the same thing the Move class does inside.
 * The generator is a private method of chess.js 1.4: if a later version renames it, this falls back to the
 * slow public list (same moves, same order), and `board.test.ts` says so.
 */
export function legalMoves(chess: Chess): LegalMove[] {
  const gen = (chess as unknown as WithGenerator)._moves;
  if (typeof gen !== 'function') {
    return chess.moves({ verbose: true }).map((m) => {
      const out: LegalMove = { from: m.from, to: m.to, piece: m.piece };
      if (m.captured) out.captured = m.captured;
      if (m.promotion) out.promotion = m.promotion;
      return out;
    });
  }
  return gen.call(chess, { legal: true }).map((m) => {
    const out: LegalMove = { from: squareName(m.from), to: squareName(m.to), piece: m.piece };
    if (m.captured) out.captured = m.captured;
    if (m.promotion) out.promotion = m.promotion;
    return out;
  });
}

/** True when legalMoves reads chess.js's move generator directly (the fast way). */
export function fastMovesAvailable(): boolean {
  return typeof (new Chess() as unknown as WithGenerator)._moves === 'function';
}

/** from-square -> to-squares, for the board. */
export function legalDests(fen: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const chess = load(fen);
  if (!chess) return out;
  for (const m of legalMoves(chess)) {
    const list = out.get(m.from) ?? [];
    if (!list.includes(m.to)) list.push(m.to);
    out.set(m.from, list);
  }
  return out;
}

export function uciToSan(fen: string, uci: string): string | null {
  const chess = load(fen);
  if (!chess) return null;
  return playUci(chess, uci)?.san ?? null;
}

/**
 * What the side to move gets, in pawns, if it plays the capture `uciCapture` and the trade goes on with best
 * play from both sides: taking back, pieces lined up behind, a protector pinned to its queen (trade.ts).
 * 0 when the move is not a legal capture.
 */
export function seeGain(fen: string, uciCapture: string): number {
  return captureGain(fen, uciCapture);
}

/** Captures of the side to move that win at least one pawn of material, with the whole trade played out (trade.ts). */
export function winningCaptures(fen: string): { uci: string; gain: number }[] {
  return winningTakes(fen, 1);
}

export function mateInOneMoves(fen: string): string[] {
  const chess = load(fen);
  if (!chess) return [];
  const moves = legalMoves(chess);
  // chess.js's short notation marks a checkmate with '#'; it lists the moves in the same order
  const sans = chess.moves();
  if (sans.length === moves.length) return moves.filter((_, i) => sans[i].endsWith('#')).map(moveToUci);
  const out: string[] = [];
  for (const m of moves) {
    chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    if (chess.isCheckmate()) out.push(moveToUci(m));
    chess.undo();
  }
  return out;
}

/** Same position with the other side to move; null when the side to move is in check. */
export function nullMoveFen(fen: string): string | null {
  const chess = load(fen);
  if (!chess || chess.inCheck()) return null;
  const f = fen.split(' ');
  const turn = f[1] === 'b' ? 'w' : 'b';
  const full = (Number(f[5]) || 1) + (f[1] === 'b' ? 1 : 0);
  const next = [f[0], turn, f[2] ?? '-', '-', String(Number(f[4]) || 0), String(full)].join(' ');
  return load(next) ? next : null;
}

export function isCheckOrCapture(fen: string, uci: string): boolean {
  const chess = load(fen);
  if (!chess) return false;
  const m = playUci(chess, uci);
  if (!m) return false;
  return !!m.captured || chess.inCheck();
}
