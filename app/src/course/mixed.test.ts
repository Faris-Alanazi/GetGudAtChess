import { describe, expect, it } from 'vitest';
import type { WorldAnswer } from '../contracts/explorer';
import { MIXED_LINES, MIXED_MOVES, drawRun, lineChances, mixedPool, withAlso } from './mixed';
import { OPENINGS } from './lines';
import { line } from './madeUp';
import { playOut } from './walk';
import { buildTree } from './tree';
import type { OpeningDef } from './types';

const LINES = [
  line('nf3', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4'),
  line('bb5', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Bb5 e6'),
  line('nc3', 'e4 c6 d4 d5 Nc3/Nd2 dxe4 Nxe4 Bf5'),
  line('two', 'e4 c6 Nf3 d5'),
];
const CARO = { id: 'test-mixed', side: 'black', reached: ['e4', 'c6'], lines: LINES } as unknown as OpeningDef;
const tree = buildTree(LINES, 'black');

/** Worldwide answers by position: how many games went on with each move ("d2d4 60 Nf3 20" as [san, uci, games]). */
const answers = new Map<string, [string, string, number][]>([
  [tree.byPath.get('e4 c6')!.fen, [['d4', 'd2d4', 60], ['Nf3', 'g1f3', 20], ['Nc3', 'b1c3', 20]]],
  [tree.byPath.get('e4 c6 d4 d5')!.fen, [['e5', 'e4e5', 50], ['Nc3', 'b1c3', 10], ['Nd2', 'b1d2', 15]]],
  [tree.byPath.get('e4 c6 d4 d5 e5 c5 dxc5 Nc6')!.fen, [['Nf3', 'g1f3', 30], ['Bb5', 'f1b5', 10]]],
]);
const world = (fen: string): WorldAnswer | null => {
  const m = answers.get(fen);
  if (!m) return null;
  const moves = m.map(([san, uci, games]) => ({ san, uci, games, white: games, draws: 0, black: 0 }));
  return { status: 'ok', games: m.reduce((s, x) => s + x[2], 0), white: 0, draws: 0, black: 0, moves };
};
/** Random numbers in a fixed row, from the start again after the last. */
const row = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe('how likely each line is', () => {
  it('follows how often each reply is played worldwide, move by move', () => {
    const c = lineChances(tree, world);
    // 2.d4 (3 of 4), then 3.e5 (2 of 3, 3.Nd2 counts with 3.Nc3), then 5.Nf3 (3 of 4)
    expect(c.get('nf3')).toBeCloseTo(0.75 * (2 / 3) * 0.75);
    expect(c.get('bb5')).toBeCloseTo(0.75 * (2 / 3) * 0.25);
    expect(c.get('nc3')).toBeCloseTo(0.75 / 3);
    expect(c.get('two')).toBeCloseTo(0.25);
    expect([...c.values()].reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it('without worldwide numbers every reply is as likely as the others', () => {
    const c = lineChances(tree, () => null);
    expect(c.get('two')).toBeCloseTo(0.5);
    expect(c.get('nc3')).toBeCloseTo(0.25);
    expect(c.get('nf3')).toBeCloseTo(0.125);
  });

  it('a reply nobody plays still comes now and then', () => {
    const none = (fen: string) => { const a = world(fen); return a && { ...a, moves: a.moves.filter((m) => m.san !== 'Nf3') }; };
    const c = lineChances(tree, none);
    expect(c.get('two')).toBeGreaterThan(0);
    expect(c.get('two')).toBeLessThan(0.05);
  });
});

describe('a run of Mixed practice', () => {
  it('draws lines by their chance, each one once', () => {
    const ids = drawRun(CARO, ['nf3', 'bb5', 'nc3', 'two'], world, row(0)).map((l) => l.lineId);
    expect(ids).toEqual(['nf3', 'bb5', 'nc3', 'two']);
    // a high number picks the last one of those left
    expect(drawRun(CARO, ['nf3', 'bb5', 'nc3', 'two'], world, row(0.999)).map((l) => l.lineId)).toEqual(['two', 'nc3', 'bb5', 'nf3']);
  });

  it('keeps to the lines it is given', () => {
    expect(drawRun(CARO, ['two', 'nc3'], world, row(0.5)).map((l) => l.lineId).sort()).toEqual(['nc3', 'two']);
    expect(drawRun(CARO, [], world, row(0.5))).toEqual([]);
  });

  it('is about five minutes: it stops after enough moves of his, or enough lines', () => {
    const many = Array.from({ length: 30 }, (_, i) => line(`l${i}`, LINES[i % 4].moves.map((m) => m.san).join(' ')));
    const big = { ...CARO, id: 'test-mixed-big', lines: many } as unknown as OpeningDef;
    const run = drawRun(big, many.map((l) => l.id), () => null, Math.random);
    expect(run.length).toBeLessThanOrEqual(MIXED_LINES);
    const his = run.map((l) => l.moves.filter((_, i) => i >= 2 && i % 2 === 1).length);
    expect(his.slice(0, -1).reduce((a, b) => a + b, 0)).toBeLessThan(MIXED_MOVES);
  });

  it('every line of the course can be played as drawn, whatever the dice say', () => {
    for (const o of OPENINGS) {
      for (const l of drawRun(o, o.lines.map((x) => x.id), () => null, Math.random)) {
        expect(playOut(l.moves.map((m) => m.san)).length, `${o.id} ${l.lineId}`).toBe(l.moves.length);
      }
    }
  });
});

describe('a reply the course answers the same way', () => {
  const nc3 = tree.leafOf.get('nc3')!;
  it('takes the place of the usual one now and then, as often as it is played', () => {
    expect(withAlso(LINES[2], nc3, world, row(0.99)).map((m) => m.san)).toEqual(['e4', 'c6', 'd4', 'd5', 'Nd2', 'dxe4', 'Nxe4', 'Bf5']);
    expect(withAlso(LINES[2], nc3, world, row(0.1))).toEqual(LINES[2].moves);
    // the worldwide list names neither of them: both are as likely
    const silent = (fen: string) => { const a = world(fen); return a && { ...a, moves: [] }; };
    expect(withAlso(LINES[2], nc3, silent, row(0.4))).toEqual(LINES[2].moves);
    expect(withAlso(LINES[2], nc3, silent, row(0.6))[4].san).toBe('Nd2');
  });

  it('only when the line then ends in the same position', () => {
    const odd = line('odd', 'e4 c6 d4 d5 Nc3/Bd3 dxe4 Nxe4 Bf5');
    const t = buildTree([odd], 'black');
    expect(withAlso(odd, t.leafOf.get('odd')!, () => null, row(0.99))).toEqual(odd.moves);
    // the same moves go on, but another pawn stands elsewhere at the end
    const other = line('other', 'e4 c6 d4 d5 e5 c5 c3/a3 Nc6');
    const u = buildTree([other], 'black');
    expect(withAlso(other, u.leafOf.get('other')!, () => null, row(0.99))).toEqual(other.moves);
  });
});

describe('the lines it draws from', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const p = (id: string) => ({ id, attempts: 0, cleanRuns: 0, slips: 0, seenAt: 1 });
  it('are the ones he has looked at or practised, when there are at least four', () => {
    expect(mixedPool(ids, { a: p('a'), b: p('b'), c: p('c'), e: p('e') })).toEqual({ ids: ['a', 'b', 'c', 'e'], all: false });
    expect(mixedPool(ids, { a: p('a'), b: p('b') })).toEqual({ ids, all: true });
    expect(mixedPool(ids, Object.fromEntries(ids.map((i) => [i, p(i)])))).toEqual({ ids, all: true });
  });
});
