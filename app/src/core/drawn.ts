// A game that ends in a draw by rule on the board: threefold repetition, the 50-move
// rule, insufficient material, or stalemate. The engine sees the final position alone and cannot see a repetition,
// so its number there is not the truth: the value after the last move is 50. Read from the saved positions alone,
// so it holds both when a game is analysed and when saved games are recounted (core/opponent.ts recount).
import { Chess } from 'chess.js';
import type { DrawKind, MoveRecord } from '../contracts/types';
import { moveAccuracy } from './win';

/** The position without the move counters: pieces, side to move, castling, en passant. */
const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/** The rule by which the position after the last move is a draw, or null (also for checkmate and an empty game). */
export function drawByRule(moves: { fenBefore: string; fenAfter: string }[]): DrawKind | null {
  const last = moves[moves.length - 1];
  if (!last?.fenAfter) return null;
  let board: Chess;
  try {
    board = new Chess(last.fenAfter);
  } catch {
    return null;
  }
  if (board.isCheckmate()) return null;
  if (board.isStalemate()) return 'stalemate';
  // a repetition needs the real sequence of positions: saved moves that do not follow each other cannot show one
  const chained = moves.every((m, k) => k === 0 || positionKey(m.fenBefore) === positionKey(moves[k - 1].fenAfter));
  const key = positionKey(last.fenAfter);
  const seen = !chained ? 0 : [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)].filter((f) => f && positionKey(f) === key).length;
  if (seen >= 3) return 'repetition';
  if (board.isInsufficientMaterial()) return 'material';
  if (Number(last.fenAfter.split(' ')[4]) >= 100) return 'fifty';
  return null;
}

/**
 * The last move of a game that ends in a draw by rule, with its numbers put right: worth 50 after it (from both
 * sides), the loss and the move's accuracy from that, and no forced mate or line after it (the game is over).
 * Everything that reads the move (its mark, its words, the game's accuracy, the ledger) then follows. Other moves,
 * and a game that does not end so, are returned as they are.
 */
export function withDrawnEnd(moves: MoveRecord[]): MoveRecord[] {
  const kind = drawByRule(moves);
  const idx = moves.length - 1;
  if (!kind) {
    if (idx < 0 || moves[idx].drawnEnd === undefined) return moves;
    const { drawnEnd: _d, ...rest } = moves[idx];
    return [...moves.slice(0, idx), rest];
  }
  const { mateIn: _m, refutation: _r, deepWinAfter: _w, ...m } = moves[idx];
  const loss = Math.max(0, m.winBefore - 50);
  return [...moves.slice(0, idx), { ...m, winAfter: 50, whiteWinAfter: 50, loss, accuracy: moveAccuracy(loss), drawnEnd: kind }];
}
