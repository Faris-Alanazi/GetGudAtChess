// What the coach drew, as far as it fits the board that is shown right now.
// A drawing can belong to several positions (the board and the moves of a line). An arrow is only real in
// some of them, so each arrow is checked against the board it is about to be drawn on: a piece must stand
// on its start square, and the arrow must be a move that piece can make or an attack it really has there.
// An arrow can then never start on an empty square, and never stays behind after the piece has moved.
import { Chess, type Square } from 'chess.js';
import { nullMoveFen } from '../core/board';
import type { BoardShape } from '../ui/board/Board';

export interface CoachDrawing { fens: string[]; shapes: BoardShape[] }

/** Is this arrow a real move (for either side) or a real attack on the board given? */
export function arrowFits(fen: string, from: string, to: string): boolean {
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return false;
  }
  const piece = board.get(from as Square);
  if (!piece) return false;
  if (board.attackers(to as Square, piece.color).includes(from as Square)) return true;
  const flipped = nullMoveFen(fen);
  for (const f of flipped ? [fen, flipped] : [fen]) {
    try {
      if (new Chess(f).moves({ verbose: true }).some((m) => m.from === from && m.to === to)) return true;
    } catch {
      /* not a position: skip */
    }
  }
  return false;
}

/** The coach's shapes for the position on the board: none for another position, and only the arrows that fit this one. */
export function coachShapesFor(d: CoachDrawing | null | undefined, fen: string): BoardShape[] {
  if (!d || !d.fens.includes(fen)) return [];
  return d.shapes.filter((s) => !s.dest || arrowFits(fen, s.orig, s.dest));
}
