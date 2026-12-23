// The puzzle pack cut from the Lichess puzzle collection (public/puzzles/pack.json, built by
// scripts/audit/puzzle-pack.audit.ts). Lichess gives the position BEFORE the opponent's move, and that move first.
import { Chess } from 'chess.js';
import { themesFromLichess } from './themes';
import type { RushPuzzle } from './types';

export type PackRow = [id: string, fen: string, moves: string, rating: number, themes: string];
export interface PackFile { v: 1; source: string; built: number; puzzles: PackRow[] }

const movesOf = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** A row checked in full (every move replayed): used when the pack is built and checked, and in tests. */
export function fromPackRow(row: PackRow): RushPuzzle | null {
  const [id, leadFen, movesText, rating, themes] = row;
  const moves = movesOf(movesText);
  if (moves.length < 2) return null;
  let fen: string;
  try {
    const c = new Chess(leadFen);
    for (const [i, u] of moves.entries()) {
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
      if (i === 0) fen = c.fen();
    }
  } catch {
    return null;
  }
  return {
    id: `li:${id}`,
    source: 'lichess',
    fen: fen!,
    solution: moves.slice(1),
    rating: Number(rating) || 1500,
    themes: themesFromLichess(themes),
    lead: { fen: leadFen, uci: moves[0] },
  };
}

/** The position after the opponent's first move; '' when it cannot be played. */
function afterLead(leadFen: string, uci: string): string {
  try {
    const c = new Chess(leadFen);
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return c.fen();
  } catch {
    return '';
  }
}

/**
 * A row as a puzzle whose board work waits until the puzzle is shown. The pack holds tens of thousands of rows,
 * every one already replayed when the pack was built: replaying them all again on every page load would freeze
 * the page for many seconds. `fen` is '' for a row that cannot be played (the run then skips it).
 */
export function lazyPackPuzzle(row: PackRow): RushPuzzle {
  const [id, leadFen, movesText, rating, themes] = row;
  const moves = movesOf(movesText);
  let fen: string | undefined;
  return {
    id: `li:${id}`,
    source: 'lichess',
    solution: moves.slice(1),
    rating: Number(rating) || 1500,
    themes: themesFromLichess(themes),
    lead: { fen: leadFen, uci: moves[0] ?? '' },
    get fen(): string {
      fen ??= moves.length >= 2 ? afterLead(leadFen, moves[0]) : '';
      return fen;
    },
  };
}

/** The pack from the app's public folder; [] when it is not there (not built yet) or cannot be read. */
export async function loadPack(): Promise<RushPuzzle[]> {
  try {
    const r = await fetch('/puzzles/pack.json');
    if (!r.ok) return [];
    const body = (await r.json()) as Partial<PackFile>;
    if (!Array.isArray(body.puzzles)) return [];
    return body.puzzles.map(lazyPackPuzzle);
  } catch {
    return [];
  }
}
