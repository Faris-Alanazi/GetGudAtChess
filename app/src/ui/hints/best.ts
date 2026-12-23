// "Show best move": which move the green arrow shows.
// - A board that steps through a saved game: the engine's best move for the move JUST PLAYED, the one the card beside
//   the board writes in words, from the position before that move. It comes from the saved analysis: no engine run.
//   When the move played was the best, the arrow sits on the played move. At the start of the game it is the best
//   first move (the best move for the side to move now), also saved.
// - Anything else (a free board, a side line, a game with no analysis): the engine is asked. With a game but no saved
//   best, it is asked about the position before the move, so the arrow still means the same thing.
import type { MoveRecord } from '../../contracts/types';
import { positionKey } from '../../core/openings';

/** One move of the game on the board. The parsed game's moves fit (core/pgn.ts parseGame). */
export interface GameMove { uci: string; fenBefore: string; fenAfter: string }

/** What the hints read from one saved, analysed move: an item of GameAnalysis.moves. */
export type SavedMove = Pick<MoveRecord, 'uci' | 'fenBefore' | 'bestUci' | 'bestSan' | 'winBefore' | 'winAfter'>;

/** A board that steps through a saved game. */
export interface GameBoard {
  /** The game's moves, in order. */
  moves: readonly GameMove[];
  /** The game's saved analysis (GameAnalysis.moves). Left out when the game has not been analysed. */
  saved?: readonly SavedMove[];
  /**
   * How many of the game's moves are on the board: 0 is the start position, k the position after the k-th move.
   * A count, not MoveRecord.ply: the two differ for a game that began from a set-up position.
   */
  ply: number;
}

export type BestHint =
  /** The engine's best move, saved with the analysis. `played`: the move just played, when the hint is about it. */
  | { source: 'saved'; uci: string; san?: string; fenBefore: string; played?: string }
  /** Ask the engine for its best move in `fen`. */
  | { source: 'engine'; fen: string; played?: string };

/** Two FENs of the same position: pieces, side to move, castling and en passant agree (the move counters may not). */
export function samePosition(a: string, b: string): boolean {
  return positionKey(a) === positionKey(b);
}

/** The game's position after `ply` of its moves; undefined when the game has no such position. */
export function gameFenAt(game: Pick<GameBoard, 'moves'>, ply: number): string | undefined {
  if (!Number.isInteger(ply) || ply < 0 || ply > game.moves.length) return undefined;
  return ply === 0 ? game.moves[0]?.fenBefore : game.moves[ply - 1].fenAfter;
}

/** Is the board showing the game's own position (not a side line, not a position from elsewhere)? */
export function onGameLine(fen: string, game: GameBoard | undefined): game is GameBoard {
  if (!game) return false;
  const here = gameFenAt(game, game.ply);
  return here !== undefined && samePosition(here, fen);
}

/**
 * The saved analysis of the game's move number i (0 = the first move), matched on its position and the move itself,
 * so an analysis of another game, or a game counted from a set-up position, is never misread.
 */
export function savedMove(game: GameBoard, i: number): SavedMove | undefined {
  const m = game.moves[i];
  if (!m || !game.saved) return undefined;
  const same = (r: SavedMove) => r.uci === m.uci && samePosition(r.fenBefore, m.fenBefore);
  const byIndex = game.saved[i];
  return byIndex && same(byIndex) ? byIndex : game.saved.find(same);
}

/** Which best move to draw for the board showing `fen`; `game` when the board steps through a saved game. */
export function bestHintFor(fen: string, game?: GameBoard): BestHint {
  if (!onGameLine(fen, game)) return { source: 'engine', fen };
  if (game.ply === 0) {
    const first = savedMove(game, 0);
    return first?.bestUci ? saved(first) : { source: 'engine', fen };
  }
  const move = game.moves[game.ply - 1];
  const rec = savedMove(game, game.ply - 1);
  return rec?.bestUci ? { ...saved(rec), played: move.uci } : { source: 'engine', fen: move.fenBefore, played: move.uci };
}

function saved(rec: SavedMove): BestHint {
  const out: BestHint = { source: 'saved', uci: rec.bestUci!, fenBefore: rec.fenBefore };
  if (rec.bestSan !== undefined) out.san = rec.bestSan;
  return out;
}
