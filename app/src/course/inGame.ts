// Where he left his opening in a real game: the first move of his own that is not the course's, and what the course
// plays there. Used by the game review (one game) and by the opening's own page (his last games together).
//   const left = leftCourse(moves.map((m) => m.san), game.playerColor);
//   left && `You left the ${left.opening.title} at ${moveLabel(left.ply)}${left.san}: the course plays …${left.course.san}`
import type { Color, GameRecord } from '../contracts/types';
import { OPENINGS } from './lines';
import { STATS_PLIES, firstMoves, mayReach, meets } from './stats';
import { START_FEN } from './trainer';
import { myTurn, pathOf, treeOf, type CourseNode, type OpeningTree } from './tree';
import type { OpeningDef } from './types';
import { nodesOf, playOut, type WalkStep } from './walk';

export interface LeftCourse {
  /** The opening of the course the game had reached. */
  opening: OpeningDef;
  /** The half-move with which he left it (1 is White's first move), and the move he played. */
  ply: number;
  san: string;
  /** The position before that move, as it stood in the game. */
  fen: string;
  /** What the course plays there, and why in one short line. */
  course: { san: string; uci: string; idea: string };
  /** The course's moves from that position to the end of the line that `link` opens, as uci, his own first
   *  (`course.uci`): to play out on the board. */
  rest: string[];
  /** The page that shows this position in the course. */
  link: string;
}

/** The page of a position of the course: its line, with `ply` moves on the board. */
export const linkTo = (lineId: string, ply: number): string => `/train/openings/${lineId}?at=${ply}`;

/**
 * The step with which he left the course for good, and the course's node before it. Null when the other side left
 * first, when the course had nothing more to say, or when the game ended inside it. Moves in another order that
 * come back to the course are part of it.
 */
function wayOut(tree: OpeningTree, nodes: (CourseNode | null)[], steps: WalkStep[], from: number): { i: number; node: CourseNode } | null {
  let i = from;
  while (i < steps.length) {
    const node = nodes[i]!;
    if (!node.children.length) return null;
    if (nodes[i + 1]) { i++; continue; }
    const back = nodes.findIndex((n, k) => k > i + 1 && n !== null);
    if (back < 0) return myTurn(tree, node) ? { i, node } : null;
    i = back;
  }
  return null;
}

/** The nodes of a game in an opening, and where it was reached (-1: it was not). */
function follow(o: OpeningDef, steps: WalkStep[]): { tree: OpeningTree; nodes: (CourseNode | null)[]; from: number } {
  const tree = treeOf(o);
  const nodes = nodesOf(tree, steps);
  return { tree, nodes, from: nodes.indexOf(tree.byPath.get(o.reached.join(' '))!) };
}

/** For the moves of a game from the usual start, and his colour in it. */
export function leftCourse(moves: readonly string[], side: Color, openings: OpeningDef[] = OPENINGS): LeftCourse | null {
  const steps = playOut(moves.slice(0, STATS_PLIES));
  for (const opening of openings) {
    if (opening.side !== side) continue;
    const { tree, nodes, from } = follow(opening, steps);
    if (from < 0) continue;
    const out = wayOut(tree, nodes, steps, from);
    if (!out) return null;
    const course = out.node.children[0];
    const lineId = course.lineIds[0];
    // played from the game's own position: after 3.Nd2, which the course answers like 3.Nc3, the knight takes from d2
    const before = steps.slice(0, out.i).map((s) => s.san);
    const rest = playOut([...before, ...pathOf(tree.leafOf.get(lineId)!).slice(out.node.ply)]).slice(out.i);
    if (!rest.length) return null; // the course's move does not exist in the game's position
    return {
      opening, ply: out.i + 1, san: steps[out.i].san,
      fen: out.i === 0 ? START_FEN : steps[out.i - 1].fen,
      course: { san: rest[0].san, uci: rest[0].uci, idea: course.idea },
      rest: rest.map((s) => s.uci),
      link: linkTo(lineId, out.node.ply),
    };
  }
  return null;
}

/** For a saved game of his. */
export function leftCourseIn(g: GameRecord, openings: OpeningDef[] = OPENINGS): LeftCourse | null {
  return /\[FEN\s/.test(g.pgn) ? null : leftCourse(firstMoves(g.pgn, STATS_PLIES), g.playerColor, openings);
}

/** One place of an opening where he leaves it. */
export interface Departure {
  /** The position before his move, the course's move there, and in how many games he played another. */
  node: CourseNode;
  course: CourseNode;
  games: number;
  /** What he played instead, the most often first. */
  played: { san: string; games: number }[];
  link: string;
}

/** The last games of his that reached an opening, and where he left it in them: the most often first, then the latest. */
export function departures(all: GameRecord[], o: OpeningDef, last = 20): { games: number; left: Departure[] } {
  const list = all.filter((g) => meets(g, o.side)).sort((a, b) => b.playedAt - a.playedAt);
  const left = new Map<CourseNode, Map<string, number>>();
  let games = 0;
  for (const g of list) {
    if (games === last) break;
    const moves = firstMoves(g.pgn, STATS_PLIES);
    if (!mayReach(moves, o)) continue;
    const steps = playOut(moves);
    const { tree, nodes, from } = follow(o, steps);
    if (from < 0) continue;
    games++;
    const out = wayOut(tree, nodes, steps, from);
    if (!out) continue;
    let m = left.get(out.node);
    if (!m) left.set(out.node, (m = new Map()));
    m.set(steps[out.i].san, (m.get(steps[out.i].san) ?? 0) + 1);
  }
  const rows = [...left].map(([node, m]) => {
    const played = [...m].map(([san, n]) => ({ san, games: n })).sort((a, b) => b.games - a.games);
    const course = node.children[0];
    return { node, course, played, games: played.reduce((s, p) => s + p.games, 0), link: linkTo(course.lineIds[0], node.ply) };
  });
  return { games, left: rows.sort((a, b) => b.games - a.games) };
}
