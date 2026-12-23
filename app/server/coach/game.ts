// The game a talk is about, and what is on his board: worked out here from the saved data, never taken from the page.
import type { GameAnalysis, GameRecord, ParsedGame } from '../../src/contracts/types';
import { parseGame } from '../../src/core/pgn';
import type { BoardStateMsg } from '../../src/coach/protocol';
import { describePosition, normSan, playLine, validFen } from './check';
import { gamesAndAnalyses } from './data';
import type { CoachSessionRecord } from './session';

export interface GameBits { game?: GameRecord; analysis?: GameAnalysis; parsed?: ParsedGame }

export async function gameBits(gameId: string | undefined, extra?: Record<string, GameAnalysis>): Promise<GameBits> {
  if (!gameId) return {};
  const { games, analyses } = await gamesAndAnalyses();
  const game = games.find((g) => g.id === gameId);
  if (!game) return {};
  let parsed: ParsedGame | undefined;
  try {
    parsed = parseGame(game.pgn);
  } catch {
    parsed = undefined;
  }
  return { game, analysis: extra?.[gameId] ?? analyses[gameId], parsed };
}

/** "1.e4 e5 2.Nf3". A game from a set-up position can begin with Black's move: "30...Nf6 31.d4". */
export const moveList = (moves: ParsedGame['moves']): string =>
  moves.map((m, i) => `${m.color === 'white' ? `${m.moveNumber}.` : i === 0 ? `${m.moveNumber}...` : ''}${m.san}`).join(' ');

export function gameHeader(b: GameBits): string {
  const g = b.game!;
  const moves = b.parsed?.moves ?? [];
  return [
    `[Game] id ${g.id}. The player played ${g.playerColor} against ${g.opponentName}. Result for the player: ${g.result} (${g.termination}).`,
    `Time control ${g.timeControl}. Opening: ${g.openingName ?? 'unknown'}. ${moves.length} half-moves.`,
    `${b.analysis ? 'The game is analysed.' : 'The game is NOT analysed yet.'}`,
    `Moves: ${moveList(moves)}`,
  ].join('\n');
}

/** The position after so many half-moves from the start of the game. */
export function fenAtPly(b: Pick<GameBits, 'parsed'>, ply: number): string | undefined {
  const moves = b.parsed?.moves;
  if (!moves) return undefined;
  if (ply === 0) return moves[0]?.fenBefore ?? b.parsed!.startFen;
  return moves[ply - 1]?.fenAfter;
}

/** Checks the board he sees and keeps it with the talk; gives the text the coach reads about it. */
export function applyBoardState(s: CoachSessionRecord, b: GameBits, board: BoardStateMsg | undefined): string | undefined {
  if (!board || !validFen(board.fen)) return undefined;
  const n = b.parsed?.moves.length ?? 0;
  const ply = Number.isInteger(board.ply) && board.ply >= 0 && board.ply <= n ? board.ply : undefined;
  let side: string[] | undefined;
  if (board.inSideLine && Array.isArray(board.sideLine) && ply !== undefined) {
    const base = fenAtPly(b, ply);
    const r = base ? playLine(base, board.sideLine.slice(0, 40).map(String)) : null;
    if (r && r.ok && (r.moves.at(-1)?.fenAfter ?? base) === board.fen) side = r.moves.map((m) => m.san);
  }
  s.board = { fen: board.fen, ply: ply ?? 0, inSideLine: !!side, sideLine: side };
  s.view = { fen: board.fen, ply };
  if (side?.length) {
    const r = playLine(fenAtPly(b, ply!)!, side);
    if (r.ok) s.view.line = { startFen: fenAtPly(b, ply!)!, basePly: ply, sans: side, fens: r.moves.map((m) => m.fenAfter) };
    for (const x of side) if (!s.allowedSans.includes(normSan(x))) s.allowedSans.push(normSan(x));
  }
  const last = ply && b.parsed ? b.parsed.moves[ply - 1] : undefined;
  const where = ply === undefined
    ? 'a position'
    : last ? `the game after move ${last.moveNumber}${last.color === 'white' ? '.' : '...'} ${last.san} (ply ${ply})` : 'the start of the game (ply 0)';
  return [
    `[Board now] The player's board shows ${where}.`,
    side ? `The player is trying their own side line from there: ${side.join(' ')}.` : '',
    `Position: ${describePosition(board.fen)}`,
    `FEN: ${board.fen}`,
  ].filter(Boolean).join('\n');
}
