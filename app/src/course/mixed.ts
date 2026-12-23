// Mixed practice: a run of about five minutes through several lines of an opening. The other side chooses its replies
// as often as they are played worldwide, so he never knows which line comes. Pure logic: the page plays the lines.
import type { WorldAnswer } from '../contracts/explorer';
import { positionKey } from '../core/openings';
import { pathOf, treeOf, type CourseNode, type OpeningTree } from './tree';
import type { CourseLine, CourseMove, CourseProgress, OpeningDef } from './types';
import { playOut } from './walk';
import { worldGames } from './world';

/** A run ends after about this many moves of his (some six seconds each), or this many lines. */
export const MIXED_MOVES = 45;
export const MIXED_LINES = 10;
/** He must have met this many lines before a run keeps to them. */
const POOL = 4;
/** Even a reply hardly anyone plays comes now and then: the least share of a position's games it counts as. */
const LEAST = 0.02;

type World = (fen: string) => WorldAnswer | null;

/** How often each reply at a position comes, together 1: as played worldwide, else all the same. */
function shares(node: CourseNode, world: World): number[] {
  const a = node.children.length > 1 ? world(node.fen) : null;
  const games = node.children.map((c) => (a ? worldGames(a, c) : 0));
  const all = games.reduce((s, g) => s + g, 0);
  if (!all) return node.children.map(() => 1 / node.children.length);
  const parts = games.map((g) => Math.max(g / all, LEAST));
  const sum = parts.reduce((s, p) => s + p, 0);
  return parts.map((p) => p / sum);
}

/** The chance of every line when the other side plays as the world does; together 1. */
export function lineChances(tree: OpeningTree, world: World): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (n: CourseNode, chance: number) => {
    if (!n.children.length) {
      for (const id of n.lineIds) out.set(id, chance / n.lineIds.length);
      return;
    }
    const part = shares(n, world);
    n.children.forEach((c, i) => walk(c, chance * part[i]));
  };
  walk(tree.root, 1);
  return out;
}

/** One of the items, by weight. `random` gives 0 to 1. */
function pick<T>(items: { item: T; weight: number }[], random: () => number): T {
  let left = random() * items.reduce((s, x) => s + x.weight, 0);
  for (const x of items) {
    left -= x.weight;
    if (left < 0) return x.item;
  }
  return items[items.length - 1].item;
}

/**
 * A line with, now and then, a reply the course answers the same way (3.Nd2 for 3.Nc3), as often as the world plays
 * it. Only when every move after it can still be played and the line ends in the same position.
 */
export function withAlso(line: CourseLine, leaf: CourseNode, world: World, random: () => number): CourseMove[] {
  let moves = line.moves;
  const nodes: CourseNode[] = [];
  for (let n: CourseNode | null = leaf; n && n.parent; n = n.parent) nodes.unshift(n);
  nodes.forEach((n, i) => {
    if (!n.also.length) return;
    const a = world(n.fenBefore);
    const all = [n.san, ...n.also].map((s) => ({ item: s, weight: a?.moves.find((m) => m.san === s)?.games ?? 0 }));
    const san = pick(all.some((x) => x.weight) ? all : all.map((x) => ({ ...x, weight: 1 })), random);
    if (san === n.san) return;
    const other = moves.map((m, k) => (k === i ? { ...m, san } : m));
    const steps = playOut(other.map((m) => m.san));
    if (steps.length === other.length && positionKey(steps[steps.length - 1].fen) === positionKey(leaf.fen)) moves = other;
  });
  return moves;
}

export interface MixedLine {
  lineId: string;
  moves: CourseMove[];
}

/** The lines of one run, drawn from `pool` by their chance, each at most once. */
export function drawRun(o: OpeningDef, pool: string[], world: World, random: () => number = Math.random): MixedLine[] {
  const tree = treeOf(o);
  const chance = lineChances(tree, world);
  let left = pool.filter((id) => tree.leafOf.has(id));
  const out: MixedLine[] = [];
  let his = 0;
  while (left.length && out.length < MIXED_LINES && his < MIXED_MOVES) {
    const id = pick(left.map((x) => ({ item: x, weight: chance.get(x) ?? 0 })), random);
    left = left.filter((x) => x !== id);
    const leaf = tree.leafOf.get(id)!;
    out.push({ lineId: id, moves: withAlso(o.lines.find((l) => l.id === id)!, leaf, world, random) });
    his += Math.floor((pathOf(leaf).length - o.reached.length + 1) / 2);
  }
  return out;
}

/** The lines a run draws from: the ones he has looked at or practised, or all of them while those are few. */
export function mixedPool(ids: string[], progress: Record<string, CourseProgress | undefined>): { ids: string[]; all: boolean } {
  const met = ids.filter((id) => progress[id]);
  return met.length >= POOL && met.length < ids.length ? { ids: met, all: false } : { ids, all: true };
}
