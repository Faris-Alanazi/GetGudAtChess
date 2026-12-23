// What stands where: the first field of a FEN ("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR") read into pieces on
// squares, and written back. A piece is its FEN letter here: "K" White's king, "k" Black's.
import type { Color, PieceRole } from '../../../contracts/types';
import { FILES } from './geometry';

export type Role = PieceRole;
export interface Piece { role: Role; color: Color }

const LETTER: Record<Role, string> = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };

/** The FEN letter of a piece. */
export function letterOf(p: Piece): string {
  return p.color === 'white' ? LETTER[p.role].toUpperCase() : LETTER[p.role];
}

export const colorOf = (letter: string): Color => (letter === letter.toUpperCase() ? 'white' : 'black');

/** "wK", "bP": how the board names a piece in the page (`data-piece`); its picture hangs on it (pieces.css). */
export const pieceCode = (letter: string): string => (colorOf(letter) === 'white' ? 'w' : 'b') + letter.toUpperCase();

/** The pieces of a FEN (or of its first field alone), a8 first. What cannot be read is left out: a board never breaks. */
export function readPlacement(text: string): Map<string, string> {
  const out = new Map<string, string>();
  text.split(' ')[0].split('/').slice(0, 8).forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '9') file += Number(ch);
      else {
        if (file < 8 && /[kqrbnp]/i.test(ch)) out.set(FILES[file] + String(8 - i), ch);
        file++;
      }
    }
  });
  return out;
}

export function writePlacement(pieces: ReadonlyMap<string, string>): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const letter = pieces.get(file + String(rank));
      if (!letter) { empty++; continue; }
      if (empty) row += String(empty);
      empty = 0;
      row += letter;
    }
    rows.push(empty ? row + String(empty) : row);
  }
  return rows.join('/');
}

/** One piece put on another square; what stood there is gone. */
export function moved(placement: string, from: string, to: string): string {
  const pieces = readPlacement(placement);
  const letter = pieces.get(from);
  if (!letter || from === to) return placement;
  pieces.delete(from);
  return writePlacement(pieces.set(to, letter));
}

export function placed(placement: string, square: string, letter: string): string {
  return writePlacement(readPlacement(placement).set(square, letter));
}

export function removed(placement: string, square: string): string {
  const pieces = readPlacement(placement);
  return pieces.delete(square) ? writePlacement(pieces) : placement;
}
