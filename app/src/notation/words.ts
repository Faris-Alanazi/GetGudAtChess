// A move in the move list's notation, in words: "Qd8" -> "Queen to d8".
import { sanToWords } from '../coach/protocol';
import type { PieceName } from './types';

export function moveWords(san: string): string {
  const w = sanToWords(san);
  return w[0].toUpperCase() + w.slice(1);
}

const PIECES: Record<string, PieceName> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** The piece that moves. Castling moves the king. */
export function pieceOf(san: string): PieceName {
  if (san.startsWith('O-O')) return 'king';
  return PIECES[san[0]] ?? 'pawn';
}
