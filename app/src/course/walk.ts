// The Learn board of an opening: the moves on the board (the course's, or the player's own tries) and where each
// one stands in the course. Pure logic: the page (ui/course/Learn.tsx) keeps the moves and the step shown.
import { Chess } from 'chess.js';
import { START_FEN } from './trainer';
import { courseNode, type CourseNode, type OpeningTree } from './tree';

export interface WalkStep {
  san: string;
  uci: string;
  from: string;
  to: string;
  /** The position after the move. */
  fen: string;
  /** 1 for the first move of the game. */
  ply: number;
}

/** Plays the moves from the start; stops at the first one that is not legal. */
export function playOut(sans: string[]): WalkStep[] {
  const chess = new Chess(START_FEN);
  const out: WalkStep[] = [];
  for (const san of sans) {
    let m;
    try {
      m = chess.move(san);
    } catch {
      break;
    }
    out.push({ san: m.san, uci: m.from + m.to + (m.promotion ?? ''), from: m.from, to: m.to, fen: chess.fen(), ply: out.length + 1 });
  }
  return out;
}

function moveAt(fen: string, move: string | { from: string; to: string; promotion?: string }) {
  try {
    return new Chess(fen).move(move);
  } catch {
    return null;
  }
}
/** A move by its name ("Nf3") as uci ("g1f3") in this position; null when it is not legal there. */
export function uciAt(fen: string, san: string): string | null {
  const m = moveAt(fen, san);
  return m && m.from + m.to + (m.promotion ?? '');
}
/** And back: the name of a move given as uci. */
export const sanAt = (fen: string, uci: string): string | null =>
  moveAt(fen, { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })?.san ?? null;

/**
 * The course node of every step: [0] is the start, [k] the position after move k; null where it is not in the course.
 * A move the course answers the same way as one of its own (3.Nd2 for 3.Nc3, the `also` moves) stays in the course,
 * on that move's node, and the moves after it are followed by name (3...dxe4 4.Nxe4). Elsewhere a position is found
 * by its moves, else by what is on the board.
 */
export function nodesOf(tree: OpeningTree, steps: readonly Pick<WalkStep, 'san' | 'fen'>[]): (CourseNode | null)[] {
  const out: (CourseNode | null)[] = [tree.root];
  let at: CourseNode | null = tree.root;
  steps.forEach((s, i) => {
    const byMove: CourseNode | undefined = at?.children.find((c) => c.san === s.san || c.also.includes(s.san));
    at = byMove ?? courseNode(tree, steps.slice(0, i + 1).map((x) => x.san), s.fen);
    out.push(at);
  });
  return out;
}

/** The line ids in the order of the replies (`order`: the ones met most first). */
export function linesInOrder(tree: OpeningTree, order: (n: CourseNode) => CourseNode[] = (x) => x.children): string[] {
  const out: string[] = [];
  const walk = (n: CourseNode) => {
    const kids = order(n);
    if (!kids.length) {
      for (const id of n.lineIds) if (!out.includes(id)) out.push(id);
      return;
    }
    kids.forEach(walk);
  };
  walk(tree.root);
  return out;
}

/**
 * Where another line leaves the path to a node: its first node that is not on that path (the reply where it splits
 * off). The line's last node when the whole line is on the path.
 */
export function splitFrom(tree: OpeningTree, at: CourseNode, lineId: string): CourseNode {
  const onPath = new Set<CourseNode>();
  for (let a: CourseNode | null = at; a; a = a.parent) onPath.add(a);
  let n = tree.leafOf.get(lineId);
  if (!n) return at;
  while (n.parent && !onPath.has(n.parent)) n = n.parent;
  return n;
}

/** The line after `lineId` in that order, back to the first after the last. */
export function nextLineOf(ids: string[], lineId: string): string {
  const i = ids.indexOf(lineId);
  return ids[(i + 1) % ids.length] ?? lineId;
}
