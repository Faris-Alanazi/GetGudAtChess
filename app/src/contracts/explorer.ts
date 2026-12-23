// Worldwide move numbers for one position: how often players on Lichess played each move from it, and how those
// games ended. Asked by server/explorer/explorer.ts, shown by src/ui/explorer/WorldMoves.tsx.

export interface WorldMove {
  uci: string;
  san: string;
  /** games in which this move was played from the position */
  games: number;
  white: number;
  draws: number;
  black: number;
}

/**
 * ok: the numbers (games 0: nobody in the database reached the position). no-key: no Lichess key in Settings.
 * refused: Lichess did not accept the key. busy: Lichess asked for a pause. offline: Lichess could not be reached.
 */
export type WorldStatus = 'ok' | 'no-key' | 'refused' | 'busy' | 'offline';

export interface WorldAnswer {
  status: WorldStatus;
  /** games that reached the position, and how they ended */
  games: number;
  white: number;
  draws: number;
  black: number;
  /** the moves played from the position, most played first */
  moves: WorldMove[];
  /** Lichess's name for the opening, when it has one */
  opening?: { eco: string; name: string };
}

/** How many moves Lichess lists for a position at most: a shorter list is every move ever played there. */
export const WORLD_TOP = 12;

/** Whose games the numbers count (server/explorer/explorer.ts WORLD_QUERY). */
export const WORLD_SOURCE = 'Lichess players rated 1000–1800, blitz and rapid';

export const noWorld = (status: WorldStatus): WorldAnswer => ({ status, games: 0, white: 0, draws: 0, black: 0, moves: [] });
