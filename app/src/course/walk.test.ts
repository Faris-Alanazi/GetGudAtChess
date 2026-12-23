import { describe, expect, it } from 'vitest';
import { SMALL_CARO } from './madeUp';
import { treeOf } from './tree';
import { linesInOrder, nextLineOf, nodesOf, playOut, sanAt, splitFrom, uciAt } from './walk';

const caro = treeOf(SMALL_CARO);

describe('the Learn board', () => {
  it('plays the moves and stops at one that is not legal', () => {
    const steps = playOut(['e4', 'c6', 'd4', 'Ke2', 'd5']);
    expect(steps.map((s) => s.san)).toEqual(['e4', 'c6', 'd4']);
    expect(steps[1]).toMatchObject({ uci: 'c7c6', from: 'c7', to: 'c6', ply: 2 });
  });

  it('knows which steps are in the course: by the moves, a move answered the same way, or the position', () => {
    // 3.Nd2 is met like 3.Nc3: it stays in the course, and 3...dxe4 4.Nxe4 follow the course's moves
    const steps = playOut('e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6'.split(' '));
    const nodes = nodesOf(caro, steps);
    expect(nodes[0]).toBe(caro.root);
    expect(nodes[4]?.path).toBe('e4 c6 d4 d5');
    expect(nodes[5]?.path).toBe('e4 c6 d4 d5 Nc3');
    expect(nodes[6]?.path).toBe('e4 c6 d4 d5 Nc3 dxe4');
    expect(nodes[7]?.path).toBe('e4 c6 d4 d5 Nc3 dxe4 Nxe4');
    expect(nodes[8]).toBeNull(); // 4...Nf6 is not the course's move
  });

  it('finds the course again by the position after moves it does not have', () => {
    // 2.Nc3 d5 3.d4 is not a line of the course, but it is the very position of 2.d4 d5 3.Nc3
    const steps = playOut('e4 c6 Nc3 d5 d4'.split(' '));
    const nodes = nodesOf(caro, steps);
    expect(nodes[3]).toBeNull();
    expect(nodes[4]).toBeNull();
    expect(nodes[5]?.path).toBe('e4 c6 d4 d5 Nc3');
    const off = nodesOf(caro, playOut('e4 c6 d4 d5 f3'.split(' ')));
    expect(off[5]).toBeNull();
  });

  it('finds where another line leaves the moves on the board', () => {
    const here = caro.byPath.get('e4 c6 d4 d5 e5 c5 dxc5 Nc6')!;
    expect(splitFrom(caro, here, 'adv-c3').path).toBe('e4 c6 d4 d5 e5 c5 c3');
    expect(splitFrom(caro, here, 'bc4').path).toBe('e4 c6 Bc4');
    expect(splitFrom(caro, caro.root, 'bc4').path).toBe('e4');
  });

  it('lists the lines in the order of the replies, and finds the next one', () => {
    const ids = linesInOrder(caro);
    expect(ids).toEqual(caro.lineIds);
    const reversed = linesInOrder(caro, (n) => [...n.children].reverse());
    expect(reversed[0]).toBe('bc4');
    expect(new Set(reversed)).toEqual(new Set(ids));
    expect(nextLineOf(ids, ids[0])).toBe(ids[1]);
    expect(nextLineOf(ids, ids[ids.length - 1])).toBe(ids[0]);
  });
});

describe('a move by its name and by its squares', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('goes both ways, and says when the move is not legal there', () => {
    expect(uciAt(START, 'Nf3')).toBe('g1f3');
    expect(sanAt(START, 'g1f3')).toBe('Nf3');
    expect(uciAt(START, 'Nf6')).toBeNull();
    expect(sanAt(START, 'g1g5')).toBeNull();
    expect(uciAt('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a8=Q')).toBe('a7a8q');
    expect(sanAt('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8n')).toBe('a8=N');
  });
});
