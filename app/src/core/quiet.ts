// What a quiet move does, read from the board alone: the honest fallback when the engine shows no quick tactic.
// Each fact is something anyone can check on the board: it castles, it brings a knight or bishop off its first
// square, it pushes a pawn into the middle of the board, or it gives the side's least mobile piece more squares.
import type { PieceSymbol, Square } from 'chess.js';
import { load, playUci } from './board';
import { worldFor } from './trade';

export type QuietFact = 'castles' | 'develops' | 'worst' | 'space';

const HOME: Record<string, PieceSymbol> = { b1: 'n', g1: 'n', c1: 'b', f1: 'b', b8: 'n', g8: 'n', c8: 'b', f8: 'b' };

/** How many squares a piece on `sq` can go to, with its own side to move. */
export function reach(fen: string, sq: Square, side: 'w' | 'b'): number {
  const c = worldFor(fen, side);
  if (!c) return 0;
  try {
    return c.moves({ square: sq, verbose: true }).length;
  } catch {
    return 0;
  }
}

/** The pieces a "worst piece" can be: knights, bishops, rooks and queens. */
function officers(fen: string, side: 'w' | 'b'): { sq: Square; type: PieceSymbol }[] {
  const c = load(fen);
  if (!c) return [];
  const out: { sq: Square; type: PieceSymbol }[] = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === side && 'nbrq'.includes(p.type)) out.push({ sq: p.square, type: p.type });
  return out;
}

/** The first fact that is true of the move, or null. Also gives the piece it is about. */
export function quietDetail(fen: string, uci: string): { fact: QuietFact; piece: PieceSymbol } | null {
  const c = load(fen);
  if (!c) return null;
  const side = c.turn();
  const m = playUci(c, uci);
  if (!m) return null;
  if (m.flags.includes('k') || m.flags.includes('q')) return { fact: 'castles', piece: 'k' };
  if (!m.captured && HOME[m.from] === m.piece && (m.from[1] === (side === 'w' ? '1' : '8'))) return { fact: 'develops', piece: m.piece };
  if ('nbrq'.includes(m.piece)) {
    const mine = officers(fen, side);
    if (mine.length >= 2) {
      const before = new Map(mine.map((p) => [p.sq, reach(fen, p.sq, side)]));
      const was = before.get(m.from) ?? 0;
      const fewest = Math.min(...before.values());
      const others = [...before.entries()].filter(([s]) => s !== m.from).map(([, n]) => n);
      const now = reach(c.fen(), m.to, side);
      if (was === fewest && others.every((n) => n > was) && now > was) return { fact: 'worst', piece: m.piece };
    }
  }
  if (m.piece === 'p' && !m.captured && !m.promotion) {
    const rank = Number(m.to[1]);
    if (side === 'w' ? rank >= 4 : rank <= 5) return { fact: 'space', piece: 'p' };
  }
  return null;
}

export function quietFact(fen: string, uci: string): QuietFact | null {
  return quietDetail(fen, uci)?.fact ?? null;
}
