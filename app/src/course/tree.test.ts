import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { SMALL_CARO, line } from './madeUp';
import { buildTree, courseNode, lineThrough, myTurn, pathOf, treeOf } from './tree';

const fenAfter = (sans: string) => {
  const c = new Chess();
  for (const s of sans.split(' ')) c.move(s);
  return c.fen();
};

describe('buildTree', () => {
  const tree = buildTree([
    line('a', 'e4 c6 d4 d5 e5 c5'),
    line('b', 'e4 c6 d4 d5 Nc3 dxe4'),
    line('c', 'e4 c6 Nf3 d5'),
  ], 'black');

  it('merges the moves the lines share into one node', () => {
    expect(tree.root.children.map((c) => c.san)).toEqual(['e4']);
    const c6 = tree.byPath.get('e4 c6')!;
    expect(c6.children.map((c) => c.san)).toEqual(['d4', 'Nf3']);
    expect(c6.lineIds).toEqual(['a', 'b', 'c']);
    expect(tree.byPath.get('e4 c6 d4 d5')!.children.map((c) => c.san)).toEqual(['e5', 'Nc3']);
    expect(tree.leafOf.get('b')!.path).toBe('e4 c6 d4 d5 Nc3 dxe4');
    expect(tree.lineIds).toEqual(['a', 'b', 'c']);
  });

  it('knows whose move each one is', () => {
    const e4 = tree.byPath.get('e4')!;
    const c6 = tree.byPath.get('e4 c6')!;
    expect([e4.mine, c6.mine]).toEqual([false, true]);
    expect(e4.ply).toBe(1);
    expect(c6.uci).toBe('c7c6');
    expect(c6.fenBefore).toBe(e4.fen);
    expect(myTurn(tree, e4)).toBe(true);
    expect(myTurn(tree, c6)).toBe(false);
  });

  it('names the line and the move of an illegal or badly written move', () => {
    expect(() => buildTree([line('x', 'e4 c6 Nd5')], 'black')).toThrow(/x: move 2\.Nd5 is not legal/);
    expect(() => buildTree([line('y', 'e4 c6 Ng1f3')], 'black')).toThrow(/y: write 2\.Nf3, not Ng1f3/);
  });

  it('the first line to give an idea or a drawing keeps it', () => {
    const t = buildTree([
      { id: 'p', opening: 'caro-kann', side: 'black', moves: [{ san: 'e4', idea: 'First.' }, { san: 'c6', idea: '' }] },
      { id: 'q', opening: 'caro-kann', side: 'black', moves: [{ san: 'e4', idea: 'Second.', draw: [{ from: 'e4', tone: 'blue' }] }, { san: 'c6', idea: 'Late.' }] },
    ], 'black');
    expect(t.byPath.get('e4')!.idea).toBe('First.');
    expect(t.byPath.get('e4')!.draw).toEqual([{ from: 'e4', tone: 'blue' }]);
    expect(t.byPath.get('e4 c6')!.idea).toBe('Late.');
  });
});

describe('finding a position in the course', () => {
  const tree = treeOf(SMALL_CARO);

  it('by the moves played', () => {
    const sans = ['e4', 'c6', 'd4', 'd5'];
    expect(courseNode(tree, sans, fenAfter(sans.join(' ')))?.path).toBe('e4 c6 d4 d5');
    expect(courseNode(tree, [], new Chess().fen())).toBe(tree.root);
  });

  it('by what is on the board, after another move order', () => {
    // 3.Nd2 dxe4 4.Nxe4 reaches the very position of 3.Nc3 dxe4 4.Nxe4
    const sans = 'e4 c6 d4 d5 Nd2 dxe4 Nxe4';
    const n = courseNode(tree, sans.split(' '), fenAfter(sans));
    expect(n?.path).toBe('e4 c6 d4 d5 Nc3 dxe4 Nxe4');
  });

  it('not at all when the course does not have it', () => {
    const sans = 'e4 c6 d4 d5 f3';
    expect(courseNode(tree, sans.split(' '), fenAfter(sans))).toBeNull();
  });
});

describe('the lines through a node', () => {
  const tree = treeOf(SMALL_CARO);

  it('is built once', () => {
    expect(treeOf(SMALL_CARO)).toBe(tree);
  });

  it('pathOf gives the moves to a node', () => {
    expect(pathOf(tree.root)).toEqual([]);
    expect(pathOf(tree.byPath.get('e4 c6 d4')!)).toEqual(['e4', 'c6', 'd4']);
  });

  it('follows a line, or the first line under a node, in the order it is given', () => {
    const d5 = tree.byPath.get('e4 c6 d4 d5')!;
    expect(lineThrough(d5, 'nc3')).toBe('nc3');
    expect(lineThrough(d5, 'bc4')).toBe('adv-nf3'); // that one does not pass here
    expect(lineThrough(d5, 'bc4', (n) => [...n.children].reverse())).toBe('exchange');
  });
});
