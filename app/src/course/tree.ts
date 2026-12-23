// An opening's lines merged into one tree, move by move from the start. A move that several lines share is one node;
// its idea and drawing come from the first line that gives them. Positions are also found by what is on the board,
// so a move order the course does not show (3.Nd2 dxe4 4.Nxe4 for 3.Nc3 dxe4 4.Nxe4) lands back in the course.
import { Chess } from 'chess.js';
import { positionKey } from '../core/openings';
import type { Color } from '../contracts/types';
import { START_FEN, moveLabel } from './trainer';
import type { CourseDraw, CourseLine, OpeningDef } from './types';

export interface CourseNode {
  /** The moves from the start to this node, with spaces between ('' for the start). */
  path: string;
  /** 0 for the start, 1 after the first move, and so on. */
  ply: number;
  /** The move that leads here ('' for the start). */
  san: string;
  uci: string;
  fenBefore: string;
  /** The position after the move. */
  fen: string;
  /** The move is the player's own. */
  mine: boolean;
  idea: string;
  draw: CourseDraw[];
  /** Other moves of the other side that the course answers the same way (counted with this one). */
  also: string[];
  children: CourseNode[];
  parent: CourseNode | null;
  /** The lines through this node, in the order they are written. */
  lineIds: string[];
}

export interface OpeningTree {
  side: Color;
  root: CourseNode;
  byPath: Map<string, CourseNode>;
  /** The first node of each position (pieces, side to move, castling, en passant). */
  byPos: Map<string, CourseNode>;
  /** The last node of each line. */
  leafOf: Map<string, CourseNode>;
  /** The line ids in the order they are written. */
  lineIds: string[];
}

function rootNode(): CourseNode {
  return { path: '', ply: 0, san: '', uci: '', fenBefore: START_FEN, fen: START_FEN, mine: false, idea: '', draw: [], also: [], children: [], parent: null, lineIds: [] };
}

/** Merges the lines into one tree. Throws, naming the line and the move, when a move is not legal. */
export function buildTree(lines: CourseLine[], side: Color): OpeningTree {
  const root = rootNode();
  const byPath = new Map<string, CourseNode>([['', root]]);
  const byPos = new Map<string, CourseNode>([[positionKey(START_FEN), root]]);
  const leafOf = new Map<string, CourseNode>();
  for (const line of lines) {
    let node = root;
    root.lineIds.push(line.id);
    line.moves.forEach((mv, i) => {
      let child = node.children.find((c) => c.san === mv.san);
      if (!child) {
        const chess = new Chess(node.fen);
        let played;
        try {
          played = chess.move(mv.san);
        } catch {
          throw new Error(`${line.id}: move ${moveLabel(i + 1)}${mv.san} is not legal`);
        }
        if (played.san !== mv.san) throw new Error(`${line.id}: write ${moveLabel(i + 1)}${played.san}, not ${mv.san}`);
        const ply = i + 1;
        child = {
          path: node.path ? `${node.path} ${played.san}` : played.san,
          ply,
          san: played.san,
          uci: played.from + played.to + (played.promotion ?? ''),
          fenBefore: node.fen,
          fen: chess.fen(),
          mine: (node.fen.split(' ')[1] === 'w') === (side === 'white'),
          idea: '',
          draw: [],
          also: [],
          children: [],
          parent: node,
          lineIds: [],
        };
        node.children.push(child);
        byPath.set(child.path, child);
        const key = positionKey(child.fen);
        if (!byPos.has(key)) byPos.set(key, child);
      }
      if (!child.idea && mv.idea) child.idea = mv.idea;
      if (!child.draw.length && mv.draw?.length) child.draw = mv.draw;
      for (const a of mv.also ?? []) if (!child.also.includes(a)) child.also.push(a);
      child.lineIds.push(line.id);
      node = child;
    });
    leafOf.set(line.id, node);
  }
  return { side, root, byPath, byPos, leafOf, lineIds: lines.map((l) => l.id) };
}

const trees = new Map<string, OpeningTree>();
/** The tree of an opening, built once. */
export function treeOf(o: OpeningDef): OpeningTree {
  let t = trees.get(o.id);
  if (!t) trees.set(o.id, (t = buildTree(o.lines, o.side)));
  return t;
}

/** The course's node for a position: by the moves played, else by what is on the board. Null: not in the course. */
export function courseNode(tree: OpeningTree, sans: string[], fen: string): CourseNode | null {
  return tree.byPath.get(sans.join(' ')) ?? tree.byPos.get(positionKey(fen)) ?? null;
}

/** The moves from the start to a node. */
export const pathOf = (n: CourseNode): string[] => (n.path ? n.path.split(' ') : []);

/** The line to follow from a node: `lineId` when it passes through the node, else the node's first line. */
export function lineThrough(n: CourseNode, lineId: string, order: (n: CourseNode) => CourseNode[] = (x) => x.children): string {
  if (n.lineIds.includes(lineId)) return lineId;
  let at = n;
  while (at.children.length) at = order(at)[0];
  return at.lineIds[0] ?? n.lineIds[0] ?? lineId;
}

/** Is it the player's move in the node's position? */
export const myTurn = (tree: OpeningTree, n: CourseNode): boolean => (n.fen.split(' ')[1] === 'w') === (tree.side === 'white');
