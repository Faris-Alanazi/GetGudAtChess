// How often the player's own opponents played each move, counted in his games when a page asks for it.
// Nothing about one person is written into the course: the counts are made on his computer from his saved games.
// Positions are compared by what is on the board, so a game that reached a course position by another move order
// counts there too.
import { Chess } from 'chess.js';
import type { Color, GameRecord } from '../contracts/types';
import { positionKey } from '../core/openings';
import { countsForEvaluation } from '../eval/matrix';
import type { CourseNode } from './tree';
import type { OpeningDef } from './types';

/** How many plies of each game are read: the longest course line is 22 plies. */
export const STATS_PLIES = 24;

/** In one position: how many of the games reached it, and the moves played there. */
export interface PosStats { n: number; next: Map<string, number> }
export type OpeningStats = Map<string, PosStats>;

/** The first `n` moves of a game, read from the text of its PGN alone (comments, clocks and move numbers left out). */
export function firstMoves(pgn: string, n: number): string[] {
  const body = pgn
    .replace(/^\s*\[[^\n]*\]\s*$/gm, ' ') // header lines
    .replace(/\{[^}]*\}/g, ' ')           // comments (clocks)
    .replace(/\([^)]*\)/g, ' ')           // side lines
    .replace(/\$\d+/g, ' ');              // annotation marks
  const out: string[] = [];
  for (const raw of body.split(/\s+/)) {
    const token = raw.replace(/^\d+\.+/, '');
    if (!token || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
    out.push(token);
    if (out.length === n) break;
  }
  return out;
}

/**
 * The games that say what he meets at the board: the ones Progress counts (blitz or rapid, not a few moves only, no
 * help), against people (not the bot), with this colour, from the usual start.
 */
export const meets = (g: GameRecord, side: Color): boolean =>
  g.playerColor === side && g.source !== 'app' && countsForEvaluation(g) && !/\[FEN\s/.test(g.pgn);

/** Counts every position of the first plies of the games he played with this colour (`meets`). */
export function countGames(games: GameRecord[], side: Color, plies = STATS_PLIES): OpeningStats {
  const out: OpeningStats = new Map();
  for (const g of games) {
    if (!meets(g, side)) continue;
    const chess = new Chess();
    for (const san of firstMoves(g.pgn, plies)) {
      const key = positionKey(chess.fen());
      let played: string;
      try {
        played = chess.move(san).san;
      } catch {
        break;
      }
      let s = out.get(key);
      if (!s) out.set(key, (s = { n: 0, next: new Map() }));
      s.n++;
      s.next.set(played, (s.next.get(played) ?? 0) + 1);
    }
  }
  return out;
}

/** May a game with these first moves have reached the opening? Its own moves must be among them, by the same sides. */
export function mayReach(moves: string[], o: OpeningDef): boolean {
  const early = moves.slice(0, o.reached.length + 6);
  return o.reached.every((san, i) => early.some((m, k) => m === san && k % 2 === i % 2));
}

const memo = new WeakMap<GameRecord[], Map<string, OpeningStats>>();
/**
 * countGames for one opening, worked out once per list of games. Only the games that may have reached it are played out
 * on a board (a quick look at their text tells): his other games would not count there anyway.
 */
export function statsFor(games: GameRecord[], o: OpeningDef): OpeningStats {
  let m = memo.get(games);
  if (!m) memo.set(games, (m = new Map()));
  let s = m.get(o.id);
  if (!s) m.set(o.id, (s = countGames(games.filter((g) => mayReach(firstMoves(g.pgn, STATS_PLIES), o)), o.side)));
  return s;
}

/** How many games reached a position (the position after `node`'s move). */
export const gamesAt = (stats: OpeningStats, node: CourseNode): number => stats.get(positionKey(node.fen))?.n ?? 0;

/** How many games went on with this move from its parent's position (its `also` moves counted with it). */
export function timesPlayed(stats: OpeningStats, node: CourseNode): number {
  if (!node.parent) return 0;
  const s = stats.get(positionKey(node.parent.fen));
  if (!s) return 0;
  return [node.san, ...node.also].reduce((sum, san) => sum + (s.next.get(san) ?? 0), 0);
}

/**
 * Where the counts of the course's replies list come from, in one place. Today: the player's own games. Another
 * source (games played worldwide) can take its place; `label` then says which it is, in a few words.
 */
export interface ReplyCounts {
  /** "in your 44 games": `n` is how many games reached the position. */
  label: (n: number) => string;
  /** How many games reached the position after the node's move. */
  gamesAt: (node: CourseNode) => number;
  /** How many of the games at the node's parent went on with its move. */
  timesPlayed: (node: CourseNode) => number;
}

/** The counts of the player's own games. */
export function yourGames(stats: OpeningStats): ReplyCounts {
  return {
    label: (n) => (n ? `in your ${n} ${n === 1 ? 'game' : 'games'}` : 'not met in your games yet'),
    gamesAt: (node) => gamesAt(stats, node),
    timesPlayed: (node) => timesPlayed(stats, node),
  };
}

/** A node's children, the most played first (ties keep the written order, which follows the books). */
export function byCount(counts: ReplyCounts, node: CourseNode): CourseNode[] {
  return node.children
    .map((c, i) => ({ c, i, k: counts.timesPlayed(c) }))
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .map((x) => x.c);
}

/** What the player himself played in a position where the course has his move: his most played move and how often. */
export function hisMove(stats: OpeningStats, node: CourseNode): { n: number; top?: { san: string; k: number }; course: number } {
  const s = stats.get(positionKey(node.fen));
  if (!s) return { n: 0, course: 0 };
  const courseSan = node.children[0]?.san;
  // his most played move; when two are played equally often, the course's move is named
  let top: { san: string; k: number } | undefined;
  for (const [san, k] of s.next) if (!top || k > top.k || (k === top.k && san === courseSan)) top = { san, k };
  return { n: s.n, top, course: courseSan ? (s.next.get(courseSan) ?? 0) : 0 };
}
