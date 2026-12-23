// Positions from his saved games, and a legal move in them.
import { Chess } from 'chess.js';
import type { Color } from '../contracts/types';

export type SideChoice = Color | 'both';

/** A position from one game where the side asked for is to move and has a move; null for a game that will not load. */
export function positionFrom(pgn: string, side: SideChoice, rnd: () => number = Math.random): string | null {
  let fens: string[];
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    fens = c.history({ verbose: true }).map((m) => m.before);
  } catch {
    return null;
  }
  // skip the first moves: every game looks alike there
  const pool = fens.filter((f, i) => i >= 6 && (side === 'both' || (f.split(' ')[1] === 'w') === (side === 'white')));
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
}

/** A random position from the games (a few tries), or one made with random moves when there are none. */
export function randomPosition(pgns: string[], side: SideChoice, rnd: () => number = Math.random): string {
  for (let t = 0; t < 8 && pgns.length; t++) {
    const fen = positionFrom(pgns[Math.floor(rnd() * pgns.length)], side, rnd);
    if (fen) return fen;
  }
  for (;;) {
    const c = new Chess();
    // 12 half-moves leave White to move, 13 Black: a fixed 12 never gave Black a position, and this loop never ended
    const plies = side === 'black' ? 13 : side === 'white' ? 12 : 12 + Math.floor(rnd() * 2);
    for (let i = 0; i < plies && !c.isGameOver(); i++) {
      const ms = c.moves();
      c.move(ms[Math.floor(rnd() * ms.length)]);
    }
    const turn = c.turn() === 'w' ? 'white' : 'black';
    if (!c.isGameOver() && (side === 'both' || side === turn)) return c.fen();
  }
}

export interface PickedMove { san: string; from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }

/** A random legal move in the position, in the move list's notation. */
export function pickMove(fen: string, rnd: () => number = Math.random): PickedMove {
  const moves = new Chess(fen).moves({ verbose: true });
  const m = moves[Math.min(moves.length - 1, Math.floor(rnd() * moves.length))];
  return { san: m.san, from: m.from, to: m.to, promotion: m.promotion as PickedMove['promotion'] };
}

/** The move list's notation of a move played on the board, or null when it is not legal. */
export function sanOf(fen: string, from: string, to: string, promotion?: string): string | null {
  try {
    return new Chess(fen).move({ from, to, promotion }).san;
  } catch {
    return null;
  }
}
