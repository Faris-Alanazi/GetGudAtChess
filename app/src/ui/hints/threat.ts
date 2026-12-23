// "Show threat": what the last move threatens, that is the move the side that just moved would play if it were its
// turn again. This is the "null move" method Lichess uses: the same position with the other side to move, the en
// passant square cleared, everything else kept. The engine looks at that position elsewhere (engine.ts); here are
// only the rules, so they can be checked without an engine.
import { load, nullMoveFen } from '../../core/board';

/**
 * The null move itself lives in the app's core (core/board.ts), where the move checks, the explanations and the
 * coach's arrows already use it. The hints use that one function, so the two can never drift apart; threat.test.ts
 * pins what the hints rely on (side flipped, en passant cleared, castling kept, counters, none in check).
 */
export { nullMoveFen };

/**
 * When a threat is real enough to draw. "Winning chance" is the threatening side's chance out of 100 with the
 * engine's best play (core/win.ts winPercent), the same scale as everywhere else in the app.
 */
export const THREAT = {
  /** Its chance with a free move must beat its chance in the real position by at least this many points. */
  minGain: 10,
} as const;

/** Computer rounding: 16.4 - 6.4 comes out as 9.999999999999998. A gain this close to the line counts as on it. */
const ROUNDING = 1e-9;

export interface ThreatNumbers {
  /** The threatening side's winning chance in the real position (the other side to move). */
  realWin: number;
  /** Its winning chance in the null position (itself to move again). */
  nullWin: number;
  /**
   * The engine's mate score in the null position. The threatening side is the side to move there, so this is
   * already from its side: above 0, it mates.
   */
  nullMate?: number;
}

/**
 * Is the threat real? Yes when the side that just moved would have a forced mate with a free move, or when the free
 * move lifts its winning chance by THREAT.minGain points or more. Otherwise it is only a quiet move, and the player
 * is never shown it as a "threat".
 */
export function threatIsReal({ realWin, nullWin, nullMate }: ThreatNumbers): boolean {
  if (nullMate !== undefined && nullMate > 0) return true;
  if (!Number.isFinite(realWin) || !Number.isFinite(nullWin)) return false;
  return nullWin - realWin >= THREAT.minGain - ROUNDING;
}

/**
 * The position the engine searches for the threat: the null move of the board. None when there is nothing to look
 * for: the side to move is in check (no passing), the game is over (checkmate or stalemate), or it is not a position.
 */
export function threatFen(fen: string): string | null {
  const chess = load(fen);
  if (!chess || chess.inCheck() || chess.moves().length === 0) return null;
  return nullMoveFen(fen);
}
