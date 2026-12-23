// The opponent's side of a game: the same events (mistakes, chances, threats) and summary as the player's,
// worked out with the same rules, by swapping who is "the player". The Progress page compares the player
// with the players the player faces through this.
import type { GameAnalysis, GameRecord, MoveRecord, OpponentSide } from '../contracts/types';
import { EVENTS_VERSION, buildEvents, summarise } from './events';
import { withDrawnEnd } from './drawn';
import { withMarks } from './marks';
import { phasesForFens } from './phases';
import { SPECIAL_VERSION } from './special';

/** Bump when the events rules change, so old opponent sides are worked out again. */
/** 2: worked out with the trade checker (core/trade.ts), like the player's own events (EVENTS_VERSION 2). */
export const OPPONENT_VERSION = 2;

/** The game as the opponent saw it: the opponent's colour, the opponent's result, the opponent's rating. */
export function mirrorGame(g: GameRecord): GameRecord {
  return {
    ...g,
    playerColor: g.playerColor === 'white' ? 'black' : 'white',
    playerName: g.opponentName,
    opponentName: g.playerName,
    playerRating: g.opponentRating,
    opponentRating: g.playerRating,
    result: g.result === 'win' ? 'loss' : g.result === 'loss' ? 'win' : 'draw',
  };
}

const mirrorMoves = (moves: MoveRecord[]): MoveRecord[] => moves.map((m) => ({ ...m, isPlayer: !m.isPlayer }));

/** The opponent's events and summary for one analysed game. About a tenth of a second. */
export function opponentSide(game: GameRecord, moves: MoveRecord[]): OpponentSide {
  const g = mirrorGame(game);
  const mm = mirrorMoves(moves);
  const { ledger, chances, threats } = buildEvents(g, mm);
  return { version: OPPONENT_VERSION, ledger, chances, threats, summary: summarise(g, mm, ledger) };
}

/** True when the saved analysis has a current opponent side. */
export const hasOpponentSide = (a: GameAnalysis): boolean => a.opponent?.version === OPPONENT_VERSION;

/**
 * Every saved move of both sides marked again from what it saves, with the current rules (core/marks.ts): the plain
 * mark, Miss, Brilliant and Great, and the numbers of a last move that drew by rule. No engine: a move that lacks the deep look keeps its plain mark (or Miss).
 */
export function remark(moves: MoveRecord[]): MoveRecord[] {
  // a draw by rule on the board at the end is worth 50 after the last move (decisions §8), also in old saved games
  return withMarks(withDrawnEnd(moves));
}

/**
 * Every saved move's part of the game worked out again from its position, with the current rule (core/phases.ts).
 * The part is first set when a game is analysed, so without this a change of rule left old games on the old split.
 * A game whose positions were not all saved keeps its saved split. An unchanged move is not copied.
 */
export function rephase(moves: MoveRecord[]): MoveRecord[] {
  if (moves.some((m) => !m.fenBefore)) return moves;
  const phases = phasesForFens(moves.map((m) => m.fenBefore));
  return moves.map((m, i) => (m.phase === phases[i] ? m : { ...m, phase: phases[i] }));
}

/** Everything worked out from the saved moves alone (no engine), with the current rules: each move's part of the game, the marks of both sides, the player's events and summary, and the opponent's side. */
export function recount(game: GameRecord, saved: MoveRecord[]): Pick<GameAnalysis, 'moves' | 'ledger' | 'chances' | 'threats' | 'summary' | 'eventsVersion' | 'opponent' | 'specialVersion'> {
  const moves = remark(rephase(saved));
  const { ledger, chances, threats } = buildEvents(game, moves);
  return {
    moves, ledger, chances, threats, summary: summarise(game, moves, ledger), eventsVersion: EVENTS_VERSION,
    opponent: opponentSide(game, moves),
    // Brilliant and Great were worked out just now with the current rules (from the saved deep looks)
    specialVersion: SPECIAL_VERSION,
  };
}

/** True when the saved analysis's events, marks and opponent side follow the current rules: a change of any of them counts the game again. */
export const isCounted = (a: GameAnalysis): boolean => a.eventsVersion === EVENTS_VERSION && a.specialVersion === SPECIAL_VERSION && hasOpponentSide(a);

/** The analysis as the opponent saw it, for the same evaluation maths. Null without a current opponent side. */
export function mirrorAnalysis(a: GameAnalysis): GameAnalysis | null {
  if (!hasOpponentSide(a)) return null;
  const o = a.opponent!;
  return { ...a, moves: mirrorMoves(a.moves), ledger: o.ledger, chances: o.chances, threats: o.threats, summary: o.summary, opponent: undefined };
}
