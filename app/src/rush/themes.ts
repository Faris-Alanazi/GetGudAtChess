// Puzzle rush: the numbers, the theme names in plain words, and the themes of the collection's puzzles and of his own
// positions. Which puzzles train which weak spot: trainer/ideas.ts.
import type { LeakCause, SpotId, TacticTag } from '../contracts/types';
import { LEAK_NAMES } from '../eval/names';
import { SPOTS } from '../eval/spots';
import type { FocusKey, RushTheme } from './types';

export const RUSH = {
  strikes: 3, clock5: 300_000, clock3: 180_000, stepRating: 35, maxRating: 2000,
} as const;

export const THEME_NAMES: Record<RushTheme, string> = {
  fork: 'One piece attacks two',
  pin: 'A piece that cannot move',
  skewer: 'Attack through a piece',
  discovered: 'Move one piece, another attacks',
  hanging: 'A free piece',
  trapped: 'A piece with nowhere to go',
  removeDefender: 'Take away the guard',
  mate1: 'Checkmate in one move',
  mate2: 'Checkmate in two moves',
  backRank: 'Checkmate on the back row',
  defence: 'Stop their threat',
  quiet: 'A calm strong move',
  endgame: 'Few pieces left',
  promotion: 'Make a new queen',
  opening: 'Early in the game',
  other: 'Other ideas',
};

/** The order the themes are listed in (and the order the pack builder files a puzzle under its first theme). */
export const THEME_ORDER: RushTheme[] = [
  'defence', 'quiet', 'hanging', 'trapped', 'removeDefender', 'pin', 'skewer', 'discovered', 'fork',
  'backRank', 'mate1', 'mate2', 'promotion', 'endgame', 'opening',
];

/** The player's own position from one of these spots is a puzzle with this theme even when no tactic tag names it. */
const OWN_THEME: Partial<Record<SpotId, RushTheme>> = { 'chance.free_piece': 'hanging', 'chance.fork': 'fork' };
/** The spots with no pattern to see: the player's own positions from them have no theme that says anything (['other']). */
const NO_PATTERN: SpotId[] = ['chance.later', 'safe.later', 'better.opening', 'better.endgame', 'better.winning', 'better.calm'];

export const LICHESS_THEME: Record<string, RushTheme> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discoveredAttack: 'discovered',
  doubleCheck: 'discovered',
  hangingPiece: 'hanging',
  trappedPiece: 'trapped',
  capturingDefender: 'removeDefender',
  deflection: 'removeDefender',
  attraction: 'removeDefender',
  mateIn1: 'mate1',
  mateIn2: 'mate2',
  backRankMate: 'backRank',
  defensiveMove: 'defence',
  quietMove: 'quiet',
  endgame: 'endgame',
  pawnEndgame: 'endgame',
  rookEndgame: 'endgame',
  queenEndgame: 'endgame',
  bishopEndgame: 'endgame',
  knightEndgame: 'endgame',
  promotion: 'promotion',
  advancedPawn: 'promotion',
  opening: 'opening',
};

const TAG_THEME: Record<TacticTag, RushTheme> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discovered_attack: 'discovered',
  double_check: 'discovered',
  hanging_piece: 'hanging',
  removing_defender: 'removeDefender',
  trapped_piece: 'trapped',
  back_rank_mate: 'backRank',
  mate_in_1: 'mate1',
  mate_in_2: 'mate2',
  mate_in_3: 'other',
  promotion: 'promotion',
  unclear: 'other',
};

const DEFENCE_CAUSES: LeakCause[] = ['hung_piece', 'walked_into_tactic', 'missed_threat', 'allowed_mate'];

const uniq = <T,>(xs: T[]): T[] => [...new Set(xs)];

/** Lichess theme words ("fork middlegame short") to rush themes; ['other'] when none is mapped. */
export function themesFromLichess(words: string): RushTheme[] {
  const out = uniq(words.split(/\s+/).map((w) => LICHESS_THEME[w]).filter((t): t is RushTheme => !!t));
  return out.length ? out : ['other'];
}

/**
 * The themes of one of the player's own positions.
 * - A winning move the player missed: the tags describe that move, so they are the puzzle's themes.
 * - A move that let the other player do something (the four defending causes): the tags describe what THE OTHER
 *   PLAYER could do after the move the player played in the game. The puzzle itself is "stop their threat"; their trick is
 *   kept apart as `threat`, so the page never calls the player's own best move a fork when the fork was theirs.
 * - Anything else has no idea that can be named: ['other'] (the page then names none).
 * When the position's precise weak spot is known and names a pattern, it decides: a Threat? spot (with the Safe?
 * shield or without) is always "stop their threat", a Chance? spot is the tagged idea (or the spot's own pattern).
 */
export function ownThemes(tags: TacticTag[], cause: LeakCause, spot?: SpotId): { themes: RushTheme[]; threat: RushTheme[] } {
  const known = uniq(tags.map((t) => TAG_THEME[t] ?? 'other')).filter((t) => t !== 'other');
  if (spot && !NO_PATTERN.includes(spot)) {
    if (!spot.startsWith('chance.')) return { themes: ['defence'], threat: known };
    const own = OWN_THEME[spot];
    return { themes: known.length ? known : own ? [own] : ['other'], threat: [] };
  }
  if (cause === 'missed_shot') return { themes: known.length ? known : ['other'], threat: [] };
  if (DEFENCE_CAUSES.includes(cause)) return { themes: ['defence'], threat: known };
  return { themes: ['other'], threat: [] };
}

const isSpot = (k: string): k is SpotId => Object.hasOwn(SPOTS, k);
const isCause = (k: string): k is LeakCause => Object.hasOwn(LEAK_NAMES, k);

/** The aims in a page address (safe.into_take,chance.fork): the known weak spots (and old causes), no repeats; null when none is given. */
export function parseFocus(text: string | null): FocusKey[] | null {
  if (!text) return null;
  const out = [...new Set(text.split(',').map((s) => s.trim()))].filter((s): s is FocusKey => isSpot(s) || isCause(s));
  return out.length ? out : null;
}
