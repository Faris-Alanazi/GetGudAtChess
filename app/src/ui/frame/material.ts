// The taken pieces and the material count beside each player, as on chess.com: each side shows the pieces it has
// taken from the other (worked out from what is missing of the other side's starting set) and "+N" when it is ahead.
import type { PieceSymbol } from 'chess.js';

export type Side = 'white' | 'black';
export interface SideMaterial { taken: PieceSymbol[]; plus: number }

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START: Partial<Record<PieceSymbol, number>> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

function countOf(placement: string): Record<Side, Record<PieceSymbol, number>> {
  const zero = (): Record<PieceSymbol, number> => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });
  const out = { white: zero(), black: zero() };
  for (const ch of placement) {
    const t = ch.toLowerCase() as PieceSymbol;
    if (!(t in VALUE)) continue;
    out[ch === t ? 'black' : 'white'][t]++;
  }
  return out;
}

/** What is missing of one side's starting set. A promoted piece fills the gap of the pawn it came from. */
function missing(have: Record<PieceSymbol, number>): PieceSymbol[] {
  // pieces above the starting count were pawns once
  let promoted = 0;
  for (const t of ORDER) if (t !== 'p') promoted += Math.max(0, have[t] - (START[t] ?? 0));
  const out: PieceSymbol[] = [];
  for (const t of ORDER) {
    const had = t === 'p' ? 8 - promoted : (START[t] ?? 0);
    for (let i = have[t]; i < had; i++) out.push(t);
  }
  return out;
}

export function materialOf(fen: string): Record<Side, SideMaterial> {
  const c = countOf(fen.split(' ')[0] ?? '');
  const worth = (s: Side) => ORDER.reduce((sum, t) => sum + c[s][t] * VALUE[t], 0);
  const lead = worth('white') - worth('black');
  return {
    white: { taken: missing(c.black), plus: Math.max(0, lead) },
    black: { taken: missing(c.white), plus: Math.max(0, -lead) },
  };
}

export const PIECE_VALUE = VALUE;
