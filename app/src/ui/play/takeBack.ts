// Taking a move back in a game against the bot. Pure: works on the list of plies played so far,
// each with the position and both clocks as they were just before it.
import type { Color } from '../../contracts/types';

export interface ClockReading { white: number; black: number }

/** One ply of the game: who played it, and the position and clocks (ms left) just before it. */
export interface PlyLog { by: Color; fenBefore: string; clocksBefore: ClockReading }

export interface TakeBack {
  /** Plies to undo: 1 (the player's move, the bot has not answered yet) or 2 (the player's move and the bot's answer). */
  undo: 1 | 2;
  /** The position before the player's move: it is the player's turn again. */
  fen: string;
  /** Both clocks as they showed before the player's move. */
  clocks: ClockReading;
}

/** What taking back the player's last move does, or null when there is no move of the player's to take back. */
export function takeBackOf(plies: PlyLog[], player: Color): TakeBack | null {
  const n = plies.length;
  if (!n) return null;
  const last = plies[n - 1];
  if (last.by === player) return { undo: 1, fen: last.fenBefore, clocks: { ...last.clocksBefore } };
  const mine = plies[n - 2];
  if (!mine || mine.by !== player) return null;
  return { undo: 2, fen: mine.fenBefore, clocks: { ...mine.clocksBefore } };
}

/** The line shown while playing a normal game with take-backs. */
export function takeBackLine(count: number): string | null {
  if (count <= 0) return null;
  return `Take-backs: ${count}. This game will not count in your progress.`;
}
