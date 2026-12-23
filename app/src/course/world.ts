// The course's replies with the worldwide numbers (src/contracts/explorer.ts): how many players went on with each
// reply the course answers, and what else is played that the course does not answer. The replies that
// matter are the ones most people play, not only those of the player's own games.
import type { WorldAnswer, WorldMove } from '../contracts/explorer';
import type { CourseNode } from './tree';

/** A move's name without its signs: "Nd6" for "Nd6#". */
export const bare = (san: string) => san.replace(/[+#!?]/g, '');

/** Does a worldwide move count for this reply: the reply itself, or another move the course answers the same way. */
function counts(m: WorldMove, c: Pick<CourseNode, 'uci' | 'san' | 'also'>): boolean {
  return m.uci === c.uci || bare(m.san) === bare(c.san) || c.also.some((s) => bare(s) === bare(m.san));
}

/** Games worldwide that went on with this reply (with the moves the course answers the same way). */
export function worldGames(a: WorldAnswer, c: Pick<CourseNode, 'uci' | 'san' | 'also'>): number {
  return a.moves.filter((m) => counts(m, c)).reduce((sum, m) => sum + m.games, 0);
}

/** Share of the games at the position, in whole percent ("<1" below one). */
export const pctText = (part: number, all: number): string => {
  if (all <= 0) return '';
  const p = (100 * part) / all;
  return p > 0 && p < 1 ? '<1' : String(Math.round(p));
};

/**
 * The replies, most played worldwide first (ties keep the course's order), and the moves played here that the
 * course does not answer, most played first, with the games they take together (also the ones past Lichess's list).
 */
export function worldReplies(a: WorldAnswer, kids: CourseNode[]): { kids: CourseNode[]; others: WorldMove[]; otherGames: number } {
  const sorted = kids
    .map((c, i) => ({ c, i, k: worldGames(a, c) }))
    .sort((x, y) => y.k - x.k || x.i - y.i)
    .map((x) => x.c);
  const others = a.moves.filter((m) => !kids.some((c) => counts(m, c)));
  const covered = kids.reduce((sum, c) => sum + worldGames(a, c), 0);
  return { kids: sorted, others, otherGames: Math.max(0, a.games - covered) };
}
