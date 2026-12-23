// An independent audit of the maths: every engine number, accuracy and mark of hundreds of real games was worked out
// again outside the app. What it found broken is pinned here, so it stays fixed.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { MoveRecord } from '../contracts/types';
import { marksOf } from './marks';
import { moveAccuracy } from './win';

interface Nums { wb: number; wa: number; best: string; bestMateIn?: number; mateIn?: number }

/** Saved moves (no deep lines) for a line of uci moves from the start, with each mover's numbers. Black is the player. */
function saved(line: string[], nums: Nums[]): MoveRecord[] {
  const c = new Chess();
  return line.map((u, i) => {
    const fenBefore = c.fen();
    const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.slice(4) || undefined });
    const n = nums[i];
    const loss = Math.max(0, n.wb - n.wa);
    const white = mv.color === 'w';
    const rec: MoveRecord = {
      ply: i + 1, moveNumber: Math.floor(i / 2) + 1, color: white ? 'white' : 'black', isPlayer: !white,
      san: mv.san, uci: u, fenBefore, fenAfter: c.fen(),
      winBefore: n.wb, winAfter: n.wa, loss, accuracy: moveAccuracy(loss),
      bestUci: n.best, whiteWinAfter: white ? n.wa : 100 - n.wa, phase: 'opening', clockState: 'normal', decided: false,
    };
    if (n.bestMateIn !== undefined) rec.bestMateIn = n.bestMateIn;
    if (n.mateIn !== undefined) rec.mateIn = n.mateIn;
    return rec;
  });
}

describe('a Miss only ever replaces a Mistake or a Blunder (decisions §2): never the engine\'s first choice', () => {
  // White hands Black a winning position (loses 40), then Black's move loses 14 by the search after it.
  const handed = (blackBest: string) => saved(['e2e4', 'e7e5'], [
    { wb: 60, wa: 20, best: 'd2d4' },
    { wb: 80, wa: 66, best: blackBest },
  ]);

  it('the engine\'s first choice stays Best, even when the search after it scores it lower', () => {
    // found in real games: 2 moves were "Missed chance" while being the engine's own top move
    const k = marksOf(handed('e7e5'))[1];
    expect(k.label).toBe('best');
    expect(k.missWhy).toBeUndefined();
  });

  it('any other move losing as much is still a Miss (a handed chance let slip)', () => {
    const k = marksOf(handed('c7c5'))[1];
    expect(k.label).toBe('miss');
    expect(k.missWhy).toEqual({ kind: 'chance' });
  });

  // Black had a forced mate (with the engine's first choice), and after the move no mate is found any more.
  const mate = (blackBest: string) => saved(['e2e4', 'e7e5'], [
    { wb: 50, wa: 2.5, best: 'd2d4' },
    { wb: 97.5, wa: 85.5, best: blackBest, bestMateIn: 4 },
  ]);

  it('the engine\'s first choice is not a "missed mate" either: the search after it only lost sight of the mate', () => {
    const k = marksOf(mate('e7e5'))[1];
    expect(k.label).toBe('best');
    expect(k.missWhy).toBeUndefined();
  });

  it('another move that lets the mate go is a Miss with its mate', () => {
    const k = marksOf(mate('d7d5'))[1];
    expect(k.label).toBe('miss');
    expect(k.missWhy).toEqual({ kind: 'mate', mateIn: 4 });
  });

  it('without a chance or a mate, a costly move keeps its plain mark', () => {
    const k = marksOf(saved(['e2e4', 'e7e5'], [{ wb: 50, wa: 50, best: 'e2e4' }, { wb: 50, wa: 35, best: 'c7c5' }]))[1];
    expect(k.label).toBe('mistake');
    expect(k.missWhy).toBeUndefined();
  });
});
