// A move of a line in plain words, and two small things about squares that several explanations need.
import type { Move, PieceSymbol, Square } from 'chess.js';
import { ROLE } from './board';

/** A move in plain words: "bishop takes knight on f3", "knight to c7", "castling short", "pawn to e8 (a new queen)". */
export function say(m: Move, names = true): string {
  if (m.flags.includes('k')) return 'castling short';
  if (m.flags.includes('q')) return 'castling long';
  const base = m.captured ? `${ROLE[m.piece]} takes ${ROLE[m.captured]} on ${m.to}` : `${ROLE[m.piece]} to ${m.to}`;
  return m.promotion && names ? `${base} (a new ${ROLE[m.promotion as PieceSymbol]})` : base;
}

/** The square the captured piece stood on (a pawn taken in passing stands beside the square the capture lands on). */
export const takenOn = (m: Move): string => (m.flags.includes('e') ? m.to[0] + m.from[1] : m.to);

/** The squares strictly between two squares on one line (row, column or diagonal); empty when they are not on one line. */
export function between(a: string, b: string): Square[] {
  const [af, ar] = [a.charCodeAt(0), Number(a[1])], [bf, br] = [b.charCodeAt(0), Number(b[1])];
  if (!(af === bf || ar === br || Math.abs(af - bf) === Math.abs(ar - br))) return [];
  const df = Math.sign(bf - af), dr = Math.sign(br - ar);
  const out: Square[] = [];
  for (let f = af + df, r = ar + dr; f !== bf || r !== br; f += df, r += dr) out.push(`${String.fromCharCode(f)}${r}` as Square);
  return out;
}
