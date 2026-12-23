// Where a game came from: the label on the game's own page, in My games on every game that is not from chess.com, and the
// filter there.
import type { GameRecord } from '../../contracts/types';

/** The three kinds the filter knows: chess.com, played here (alone against the bot, or with the coach), added by hand. */
export type Origin = 'chesscom' | 'here' | 'hand';
export type OriginFilter = 'all' | Origin;

export const ORIGIN_FILTERS: { value: OriginFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'chesscom', label: 'chess.com' },
  { value: 'here', label: 'Played here' },
  { value: 'hand', label: 'Added by hand' },
];

export function originOf(g: Pick<GameRecord, 'source'>): Origin {
  return g.source === 'chesscom' ? 'chesscom' : g.source === 'manual' ? 'hand' : 'here';
}

export function matchesOrigin(g: Pick<GameRecord, 'source'>, f: OriginFilter): boolean {
  return f === 'all' || originOf(g) === f;
}

/**
 * The game's label: "chess.com", "Normal game" or "With the coach" (the two names of the Play page), or "Added by hand". The
 * bot's level is not in it: the name beside it says it already. Until 23 Dec 2026 a game with the coach could be saved as a
 * bot game: it is known by having no clock, which every normal game has.
 */
export function gameLabel(g: Pick<GameRecord, 'source' | 'appMode' | 'timeControl'>): string {
  const o = originOf(g);
  if (o === 'chesscom') return 'chess.com';
  if (o === 'hand') return 'Added by hand';
  return g.appMode === 'coach' || g.timeControl === '-' ? 'With the coach' : 'Normal game';
}
