// The lines of an opening in a few groups, for the list beside the board: one group for each main reply of the other
// side ("2.d4 3.e5"), and in it the lines by the replies that tell them apart ("4.dxc5 5.Bb5"). Only their replies are
// written, so the list never gives his own moves away in Practice.
import type { CourseNode, OpeningTree } from './tree';

/** Never more groups than this. */
export const GROUPS = 12;
/** A group is split where the other side chooses again: one with more than six lines as long as that makes no more
 *  than nine groups, one with more than eight (a wall when it is open) as long as it makes no more than GROUPS. */
const splits = (lines: number, groupsThen: number) => (lines > 6 && groupsThen <= 9) || (lines > 8 && groupsThen <= GROUPS);

export interface LineRow {
  id: string;
  /** Their replies after the group's own, where they had a choice. */
  replies: CourseNode[];
}
export interface LineGroup {
  /** The reply that starts the group, and their replies up to it where they had a choice (itself the last). */
  head: CourseNode;
  way: CourseNode[];
  rows: LineRow[];
}

type Order = (n: CourseNode) => CourseNode[];

/** Down to the next place where the other side has a choice, or to the end of the line. */
export function fork(n: CourseNode): CourseNode {
  let at = n;
  while (at.children.length === 1) at = at.children[0];
  return at;
}

export function groupLines(tree: OpeningTree, order: Order = (n) => n.children): LineGroup[] {
  const rows = (n: CourseNode, replies: CourseNode[]): LineRow[] => {
    const f = fork(n);
    if (!f.children.length) return f.lineIds.map((id) => ({ id, replies }));
    return order(f).flatMap((c) => rows(c, [...replies, c]));
  };
  const first = fork(tree.root);
  // an opening with a single line: the group is the line
  let heads = first.children.length ? order(first) : [first];
  for (;;) {
    const crowded = heads.filter((h) => splits(h.lineIds.length, heads.length - 1 + fork(h).children.length));
    if (!crowded.length) break;
    const big = crowded.reduce((a, b) => (b.lineIds.length > a.lineIds.length ? b : a));
    heads = heads.flatMap((h) => (h === big ? order(fork(h)) : [h]));
  }
  return heads.map((head) => ({ head, way: choicesTo(head), rows: rows(head, []) }));
}

export const groupOf = (groups: LineGroup[], lineId: string): LineGroup | undefined => groups.find((g) => g.rows.some((r) => r.id === lineId));

/** Every reply on the way to a node where the other side had a choice, from the start. */
export function choicesTo(node: CourseNode): CourseNode[] {
  const out: CourseNode[] = [];
  for (let n: CourseNode | null = node; n?.parent; n = n.parent) if (!n.mine && n.parent.children.length > 1) out.unshift(n);
  return out;
}

/** Every such reply of a line: what tells it from the others, and nothing of his own moves. */
export function repliesOf(tree: OpeningTree, lineId: string): CourseNode[] {
  const leaf = tree.leafOf.get(lineId);
  return leaf ? choicesTo(leaf) : [];
}
