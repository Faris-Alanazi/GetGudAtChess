import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARK_ORDER } from '../labels';
import { litSquares } from './marks';

const NOBODY = new Map<string, string>();
const lit = (o: Partial<Parameters<typeof litSquares>[0]>) => Object.fromEntries(litSquares({ page: {}, picked: null, targets: [], pieces: NOBODY, over: null, ...o }));

describe('the coloured squares', () => {
  it('shows what the page asked for, one element per square', () => {
    expect(lit({ page: { e2: 'last-move', e4: 'last-move hl-red' } })).toEqual({ e2: 'last-move', e4: 'last-move hl-red' });
    expect(litSquares({ page: { e4: 'last-move' }, picked: 'e4', targets: ['e4'], pieces: NOBODY, over: null })).toHaveLength(1);
  });

  it('the picked piece colours its square, together with what is there already', () => {
    expect(lit({ picked: 'g1' })).toEqual({ g1: 'selected' });
    expect(lit({ page: { g1: 'check' }, picked: 'g1' })).toEqual({ g1: 'check selected' });
  });

  it('a legal square has a dot, and a ring when a piece stands there', () => {
    expect(lit({ targets: ['e3', 'd4'], pieces: new Map([['d4', 'p']]) })).toEqual({ e3: 'move-dest', d4: 'move-dest oc' });
  });

  it('the square under the piece in the hand lights up only when it is legal', () => {
    expect(lit({ targets: ['e3', 'e4'], over: 'e4' })).toEqual({ e3: 'move-dest', e4: 'move-dest hover' });
    expect(lit({ targets: ['e3'], over: 'h8' })).toEqual({ e3: 'move-dest' });
  });
});

// The colours themselves, read from the style sheet (tests never draw a board).
describe('core.css', () => {
  const css = readFileSync(path.join(__dirname, 'core.css'), 'utf8');
  const at = (selector: string) => css.indexOf(`.cc-square.${selector} {`);

  it('has a colour for every class a square can get', () => {
    for (const c of ['last-move', 'selected', 'move-dest', 'oc.move-dest', 'check', 'hl-red', 'hl-green', 'hl-yellow', 'hl-blue', 'hl-orange', 'hl-pending', ...MARK_ORDER.map((m) => `hl-m-${m}`)]) {
      expect(at(c), c).toBeGreaterThan(0);
    }
  });

  it('a colour the page or the player gives a square wins over the last move, the picked piece and the check', () => {
    // equal weights: the later rule wins
    for (const below of ['last-move', 'selected', 'move-dest', 'check']) for (const over of ['hl-red', 'hl-m-best']) expect(at(over)).toBeGreaterThan(at(below));
  });

  it('only transform and opacity ever move', () => {
    const moved = [...css.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].replace(/\([^)]*\)/g, '').split(',').map((t) => t.trim().split(/\s+/)[0]));
    expect(moved.length).toBeGreaterThan(1);
    for (const what of moved) expect(['transform', 'opacity', 'none']).toContain(what);
  });
});
