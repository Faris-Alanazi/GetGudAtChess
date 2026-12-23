import { describe, expect, it } from 'vitest';
import { GROUPS, choicesTo, groupLines, groupOf, repliesOf } from './groups';
import { OPENINGS } from './lines';
import { buildTree, treeOf, type CourseNode } from './tree';
import type { CourseLine } from './types';

/** Lines for Black after 1.e4 c6, named by their last replies. */
const lines = (list: string[]): CourseLine[] =>
  list.map((sans) => ({ id: sans.split(' ').slice(2).join(' '), opening: 'caro-kann', side: 'black', moves: sans.split(' ').map((san) => ({ san, idea: '' })) }));
const lab = (n: CourseNode) => `${n.ply} ${n.san}`;
/** 2.d4 with eight lines, 2.Nf3 with two, 2.Bc4 with one. */
const MANY = [
  'e4 c6 d4 d5 e5 c5 c3 Nc6', 'e4 c6 d4 d5 e5 c5 Nf3 cxd4', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Bb5 e6',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'e4 c6 d4 d5 Nc3 dxe4 f3 exf3', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6',
  'e4 c6 Nf3 d5 exd5 cxd5', 'e4 c6 Nf3 d5 e5 Bg4', 'e4 c6 Bc4 d5',
];

describe('the lines of an opening, in groups', () => {
  it('starts a group with each first reply, and splits a crowded one where they choose again', () => {
    const g = groupLines(buildTree(lines(MANY), 'black'));
    expect(g.map((x) => [x.way.map((n) => n.san).join(' '), x.rows.length])).toEqual([
      ['d4 e5', 4], ['d4 Nc3', 2], ['d4 exd5', 2], ['Nf3', 2], ['Bc4', 1],
    ]);
    expect(g[0].rows.map((r) => r.replies.map((n) => n.san).join(' '))).toEqual(['c3', 'Nf3', 'dxc5 Nf3', 'dxc5 Bb5']);
    expect(g[4].rows[0].replies).toEqual([]); // one line: nothing more to say about it
  });

  it('a short opening keeps its few groups', () => {
    const g = groupLines(buildTree(lines(MANY.slice(4)), 'black'));
    expect(g.map((x) => [x.head.san, x.rows.length])).toEqual([['d4', 4], ['Nf3', 2], ['Bc4', 1]]);
    expect(groupLines(buildTree(lines(MANY.slice(0, 1)), 'black')).map((x) => x.rows.length)).toEqual([1]);
  });

  it('splits a very long group even when there are many already, but a middling one no more', () => {
    // nine replies, the first with nine lines in three ways of three: ['e5' 3, 'Nc3' 3, 'exd5' 3] and eight others
    const third = ['e5', 'Nc3', 'exd5'].flatMap((w) => {
      const his = w === 'exd5' ? 'cxd5' : 'e6';
      return ['a3', 'h3', 'g3'].map((x) => `e4 c6 d4 d5 ${w} ${his} ${x} a6`);
    });
    const others = ['Nf3', 'Bc4', 'Nc3', 'f4', 'd3', 'c4', 'b3', 'g3'].map((x) => `e4 c6 ${x} d5`);
    const g = groupLines(buildTree(lines([...third, ...others]), 'black'));
    expect(g.map((x) => x.rows.length)).toEqual([3, 3, 3, 1, 1, 1, 1, 1, 1, 1, 1]);
    // seven lines are no wall: they stay together when nine groups are there
    const seven = groupLines(buildTree(lines([...third.slice(0, 7), ...others]), 'black'));
    expect(seven.map((x) => x.rows.length)).toEqual([7, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('follows the order it is given (the replies met most first)', () => {
    const tree = buildTree(lines(MANY), 'black');
    const back = groupLines(tree, (n) => [...n.children].reverse());
    expect(back.map((g) => g.head.path)).toEqual([...groupLines(tree)].reverse().map((g) => g.head.path));
  });

  it('finds the group and the replies of a line', () => {
    const tree = buildTree(lines(MANY), 'black');
    const id = 'd4 d5 e5 c5 dxc5 Nc6 Bb5 e6';
    expect(groupOf(groupLines(tree), id)!.head.san).toBe('e5');
    expect(repliesOf(tree, id).map(lab)).toEqual(['3 d4', '5 e5', '7 dxc5', '9 Bb5']);
    expect(choicesTo(tree.root)).toEqual([]);
  });

  it('in every opening: each line once, few groups, rows that can be told apart, and never a move of his', () => {
    for (const o of OPENINGS) {
      const groups = groupLines(treeOf(o));
      expect(groups.flatMap((g) => g.rows.map((r) => r.id)).sort(), o.id).toEqual(o.lines.map((l) => l.id).sort());
      expect(groups.length, o.id).toBeLessThanOrEqual(GROUPS);
      expect(new Set(groups.map((g) => g.way.map(lab).join(' '))).size, o.id).toBe(groups.length);
      for (const g of groups) {
        const texts = g.rows.map((r) => r.replies.map(lab).join(' '));
        expect(new Set(texts).size, `${o.id} ${g.head.path}`).toBe(texts.length);
        for (const n of [...g.way, ...g.rows.flatMap((r) => r.replies)]) expect(n.mine, `${o.id} ${n.path}`).toBe(false);
      }
    }
  });
});
