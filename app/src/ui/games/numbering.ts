// A game's own move numbers. A game that began from a set-up position does not start at White's move 1: its first
// move can be Black's move 30 ("30… Nf6"). The review page counts steps from the start of the game (0 = the start,
// 1 = after the first move played). Everything around it uses the game's own half-move number, `ply`, the one the
// game reader gives each move (core/pgn.ts parseGame): White's move 1 is ply 1, so Black's move 30 is ply 60. That is
// what the saved analysis, the ledger, drills, vision checks, bookmarks and `?ply=` links hold.
// The page turns one into the other here, and only here. In a normal game the two are the same numbers.

export interface Numbering {
  /** The game's own ply of the first move played: 1 in a normal game, 60 when the game began with Black's move 30. */
  firstPly: number;
  /** Steps from the start (0 = the start) to the game's own ply of the last move played (firstPly - 1 at the start). */
  gamePly(step: number): number;
  /** The game's own ply to steps from the start. A ply from before the first move is the start (0). */
  stepOf(gamePly: number): number;
}

/** The numbering of a game, from its start position: the side to move and the FEN's move-number field. */
export function numberingOf(startFen: string): Numbering {
  const fields = startFen.trim().split(/\s+/);
  const n = Number(fields[5]);
  // the same reading as the game reader (core/pgn.ts fenFullmove): a missing or broken move number is move 1
  const moveNumber = Number.isFinite(n) && n > 0 ? n : 1;
  const firstPly = (moveNumber - 1) * 2 + (fields[1] === 'b' ? 2 : 1);
  return {
    firstPly,
    gamePly: (step) => step + firstPly - 1,
    stepOf: (gamePly) => Math.max(0, gamePly - firstPly + 1),
  };
}
