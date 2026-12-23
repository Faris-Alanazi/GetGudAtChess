// Robustness checks for the game accuracy number (sideAccuracy / scaledAccuracy / playerAccuracy / moveAccuracy).
// Calls the real functions, no mocks, fixed random seed. Never uses the values of ACCURACY_SCALE, so it keeps
// passing if the curve's two numbers are retuned.
import { describe, expect, it } from 'vitest';
import type { MoveRecord } from '../contracts/types';
import { labelFor, moveAccuracy, playerAccuracy, scaledAccuracy, sideAccuracy } from './win';

/** mulberry32: small seeded random numbers, the same on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

/** One move for the side given, from the mover's winning chance before and the points it lost. */
function mv(ply: number, isPlayer: boolean, winBefore: number, loss: number): MoveRecord {
  const color = ply % 2 === 1 ? 'white' : 'black';
  const winAfter = Math.max(0, winBefore - loss);
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    isPlayer,
    san: 'a3',
    uci: 'a2a3',
    fenBefore: FEN,
    fenAfter: FEN,
    winBefore,
    winAfter,
    loss,
    accuracy: moveAccuracy(loss),
    label: labelFor(loss, loss === 0, false)!,
    whiteWinAfter: color === 'white' ? winAfter : 100 - winAfter,
    phase: 'middlegame',
    clockState: 'unknown',
    decided: winBefore >= 95 || winBefore <= 5,
  };
}

/** A game: plies alternate between the player (odd plies) and the opponent (even plies). */
function game(specs: Array<[winBefore: number, loss: number]>): MoveRecord[] {
  return specs.map(([wb, loss], i) => mv(i + 1, i % 2 === 0, wb, loss));
}

function inRange(x: number | undefined): void {
  expect(x).toBeDefined();
  expect(Number.isNaN(x)).toBe(false);
  expect(x as number).toBeGreaterThanOrEqual(0);
  expect(x as number).toBeLessThanOrEqual(100);
}

/** A random game of 1..120 plies: mostly small losses, some mistakes and blunders, sometimes decided positions. */
function randomGame(r: () => number): MoveRecord[] {
  const n = 1 + Math.floor(r() * 120);
  const specs: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const u = r();
    const loss = u < 0.6 ? r() * 2 : u < 0.85 ? r() * 10 : u < 0.95 ? 10 + r() * 20 : 20 + r() * 80;
    const wb = r() < 0.2 ? (r() < 0.5 ? 95 + r() * 5 : r() * 5) : 5 + r() * 90;
    specs.push([wb, Math.min(loss, wb)]);
  }
  return game(specs);
}

describe('game accuracy: edge cases', () => {
  it('an empty move list gives no number (undefined), not NaN or 0', () => {
    expect(sideAccuracy([], 'player')).toBeUndefined();
    expect(sideAccuracy([], 'opponent')).toBeUndefined();
    expect(playerAccuracy([], 'player')).toBeUndefined();
  });

  it('a side with no move in a phase gives no number for that phase', () => {
    const moves = game([[50, 0], [50, 1]]);
    expect(sideAccuracy(moves, 'player', 'endgame')).toBeUndefined();
  });

  it('a single move: perfect shows 100, a blunder shows a valid low number', () => {
    expect(sideAccuracy(game([[50, 0]]), 'player')).toBe(100);
    expect(sideAccuracy(game([[50, 0]]), 'opponent')).toBeUndefined();
    const one = sideAccuracy(game([[60, 45]]), 'player');
    inRange(one);
    expect(one as number).toBeLessThan(100);
  });

  it('all moves perfect shows exactly 100, at any game length', () => {
    for (const n of [1, 2, 10, 41, 200]) {
      const moves = game(Array.from({ length: n }, () => [50, 0] as [number, number]));
      expect(sideAccuracy(moves, 'player')).toBe(100);
      if (n > 1) expect(sideAccuracy(moves, 'opponent')).toBe(100);
    }
  });

  it('all moves terrible shows the lowest number the scale allows, within 0..100', () => {
    const moves = game(Array.from({ length: 30 }, () => [100, 100] as [number, number]));
    const worst = sideAccuracy(moves, 'player');
    inRange(worst);
    expect(worst).toBe(scaledAccuracy(0));
    for (let raw = 0; raw <= 100; raw += 0.5) expect(scaledAccuracy(raw)).toBeGreaterThanOrEqual(worst as number);
  });

  it('a side whose every move was played in a decided position still gets a valid number', () => {
    // winning throughout, small losses
    const winning = game(Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? [98, 1.5] : [2, 0.5]) as [number, number]));
    inRange(sideAccuracy(winning, 'player'));
    // lost throughout (the opponent side above): every move at a winning chance of 2
    inRange(sideAccuracy(winning, 'opponent'));
    expect(winning.every((m) => m.decided)).toBe(true);
  });

  it('the curve: 100 at 100, never outside 0..100, never going down as the raw average goes up', () => {
    expect(scaledAccuracy(100)).toBe(100);
    let prev = -Infinity;
    for (let raw = -50; raw <= 150; raw += 0.25) {
      const s = scaledAccuracy(raw);
      expect(Number.isNaN(s)).toBe(false);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });

  it('move accuracy: 100 for no loss, within 0..100, never higher for a bigger loss', () => {
    expect(moveAccuracy(0)).toBe(100);
    let prev = Infinity;
    for (let loss = -10; loss <= 200; loss += 0.25) {
      const a = moveAccuracy(loss);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(100);
      expect(a).toBeLessThanOrEqual(prev);
      prev = a;
    }
  });
});

describe('game accuracy: properties on 200 random games (fixed seed)', () => {
  const r = rng(20261219);
  const games = Array.from({ length: 200 }, () => randomGame(r));

  it('every side number is defined, never NaN and within 0..100', () => {
    for (const moves of games) {
      for (const who of ['player', 'opponent'] as const) {
        const has = moves.some((m) => m.isPlayer === (who === 'player'));
        const x = sideAccuracy(moves, who);
        if (has) inRange(x);
        else expect(x).toBeUndefined();
      }
    }
  });

  it('making one move worse never raises that side\'s number, and leaves the other side unchanged', () => {
    for (const moves of games) {
      for (const who of ['player', 'opponent'] as const) {
        const mine = moves.map((m, i) => i).filter((i) => moves[i].isPlayer === (who === 'player'));
        if (!mine.length) continue;
        const other = who === 'player' ? 'opponent' : 'player';
        const before = sideAccuracy(moves, who) as number;
        const otherBefore = sideAccuracy(moves, other);
        const i = mine[Math.floor(r() * mine.length)];
        const worse = moves.slice();
        const extra = 0.5 + r() * 40;
        worse[i] = mv(moves[i].ply, moves[i].isPlayer, moves[i].winBefore, moves[i].loss + extra);
        const after = sideAccuracy(worse, who) as number;
        expect(after).toBeLessThanOrEqual(before + 1e-9);
        expect(sideAccuracy(worse, other)).toBe(otherBefore);
      }
    }
  });
});

describe('game accuracy: a missing number', () => {
  // A move with a missing (NaN) loss is skipped, so it cannot turn the whole game number into NaN.
  it('one move with a missing loss does not turn the game number into NaN', () => {
    const moves = game([[50, 0], [50, 1], [50, Number.NaN], [50, 2]]);
    inRange(sideAccuracy(moves, 'player'));
  });
});
