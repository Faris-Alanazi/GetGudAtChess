import { describe, expect, it } from 'vitest';
import { accuracySums, labelFor, moveAccuracy, playerAccuracy, scaledAccuracy, sideAccuracy, lineValue, winPercent } from './win';
import type { MoveRecord } from '../contracts/types';

describe('win', () => {
  it('winPercent', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(100)).toBeCloseTo(59.1, 1);
    expect(winPercent(undefined, 3)).toBeCloseTo(97.5, 1);
    expect(winPercent(undefined, -2)).toBeCloseTo(2.5, 1);
    expect(winPercent(undefined, 0)).toBeLessThan(5);
    expect(winPercent(5000)).toBeCloseTo(winPercent(1000), 6);
    expect(winPercent()).toBe(50);
  });
  it('moveAccuracy', () => {
    expect(moveAccuracy(0)).toBe(100);
    expect(moveAccuracy(10)).toBeCloseTo(64.6, 1);
    expect(moveAccuracy(100)).toBeGreaterThanOrEqual(0);
  });
  it('labelFor', () => {
    expect(labelFor(25, false, false)).toBe('blunder');
    expect(labelFor(15, false, false)).toBe('mistake');
    expect(labelFor(8, false, false)).toBe('inaccuracy');
    expect(labelFor(4, false, false)).toBe('good');
    expect(labelFor(1, false, false)).toBe('excellent');
    expect(labelFor(0.2, false, false)).toBe('excellent');
    expect(labelFor(3, true, false)).toBe('best');
    expect(labelFor(30, false, true)).toBe('miss');
  });
  // a loss that cannot be worked out gets no mark, not 'blunder' nor 'excellent'
  it('labelFor: no mark without a loss', () => {
    expect(labelFor(NaN, false, false)).toBeUndefined();
    expect(labelFor(undefined as unknown as number, false, false)).toBeUndefined();
    expect(labelFor(null as unknown as number, undefined, false)).toBeUndefined();
  });
  // Best means the engine's first choice only (as chess.com counts it); any other move losing under 2 points is excellent
  it('labelFor: best is the engine first choice only', () => {
    expect(labelFor(0, true, false)).toBe('best');
    expect(labelFor(0.3, false, false)).toBe('excellent');
    expect(labelFor(1.5, false, false)).toBe('excellent');
    // engine noise: the first choice can show a small loss and stays best
    expect(labelFor(0.4, true, false)).toBe('best');
  });
  it('labelFor: a move without a recorded first choice keeps the old rule', () => {
    expect(labelFor(0.3, undefined, false)).toBe('best');
    expect(labelFor(0.6, undefined, false)).toBe('excellent');
    expect(labelFor(30, undefined, true)).toBe('miss');
  });
  it('labelFor: the borders at 2, 5, 10 and 20 are unchanged', () => {
    expect(labelFor(2, false, false)).toBe('excellent');
    expect(labelFor(2.01, false, false)).toBe('good');
    expect(labelFor(5, false, false)).toBe('good');
    expect(labelFor(5.01, false, false)).toBe('inaccuracy');
    expect(labelFor(10, false, false)).toBe('inaccuracy');
    expect(labelFor(10.01, false, false)).toBe('mistake');
    expect(labelFor(20, false, false)).toBe('mistake');
    expect(labelFor(20.01, false, false)).toBe('blunder');
  });
  it('playerAccuracy', () => {
    const m = (isPlayer: boolean, accuracy: number, phase: MoveRecord['phase'] = 'opening') =>
      ({ isPlayer, accuracy, phase, winBefore: 50, loss: 100 - accuracy }) as MoveRecord;
    const moves = [m(true, 100), m(false, 20), m(true, 50, 'endgame')];
    expect(playerAccuracy(moves, 'player')).toBe(75);
    expect(playerAccuracy(moves, 'opponent')).toBe(20);
    expect(playerAccuracy(moves, 'player', 'endgame')).toBe(50);
    expect(playerAccuracy(moves, 'player', 'middlegame')).toBeUndefined();
  });
  // The sum and the weight behind playerAccuracy, so the Progress page can
  // count every move of many games once (pooled) with the same rule as one game.
  it('accuracySums', () => {
    const m = (isPlayer: boolean, accuracy: number, phase: MoveRecord['phase'] = 'opening', winBefore = 50) =>
      ({ isPlayer, accuracy, phase, winBefore, loss: 100 - accuracy }) as MoveRecord;
    // a move played below 10% winning chance counts 0.4 (ACCURACY_LOST); a move without a loss is skipped
    const moves = [m(true, 100), m(false, 20), m(true, 50, 'endgame'), m(true, 0, 'endgame', 5), { ...m(true, 80), loss: NaN }];
    expect(accuracySums(moves, 'player')).toEqual({ sum: 150, weights: 2.4, moves: 3 });
    expect(accuracySums(moves, 'player', 'endgame')).toEqual({ sum: 50, weights: 1.4, moves: 2 });
    expect(accuracySums(moves, 'opponent')).toEqual({ sum: 20, weights: 1, moves: 1 });
    expect(accuracySums(moves, 'player', 'middlegame')).toEqual({ sum: 0, weights: 0, moves: 0 });
    expect(playerAccuracy(moves, 'player')).toBe(150 / 2.4);
    expect(playerAccuracy(moves, 'player', 'endgame')).toBe(50 / 1.4);
  });
});

// A game's accuracy: the weighted average of the side's move accuracies (a move played in a lost position counts
// less), put through one fixed curve.
describe('game accuracy', () => {
  const mv = (isPlayer: boolean, accuracy: number, phase: MoveRecord['phase'] = 'middlegame', winBefore = 50) =>
    ({ isPlayer, accuracy, phase, winBefore, loss: 100 - accuracy, color: isPlayer ? 'white' : 'black' }) as MoveRecord;

  it('scaledAccuracy: a perfect game shows 100', () => {
    expect(scaledAccuracy(100)).toBe(100);
  });
  it('scaledAccuracy: never below 0', () => {
    expect(scaledAccuracy(0)).toBeGreaterThanOrEqual(0);
  });
  it('scaledAccuracy: never goes down as the average goes up', () => {
    for (let raw = 1; raw <= 100; raw++) expect(scaledAccuracy(raw)).toBeGreaterThanOrEqual(scaledAccuracy(raw - 1));
  });
  it('scaledAccuracy: an average of 90 shows 100 - 2.84 * 10^0.89 = 78.0', () => {
    expect(scaledAccuracy(90)).toBeCloseTo(77.955, 2);
  });
  it('all perfect moves: 100', () => {
    const moves = Array.from({ length: 20 }, (_, i) => mv(i % 2 === 0, 100));
    expect(sideAccuracy(moves, 'player')).toBe(100);
    expect(sideAccuracy(moves, 'opponent')).toBe(100);
  });
  it('30 perfect moves and one that scores 0: one bad move no longer halves the game', () => {
    const moves = [...Array.from({ length: 30 }, () => mv(true, 100)), mv(true, 0)];
    const a = sideAccuracy(moves, 'player')!;
    expect(a).toBeGreaterThan(80);
    expect(a).toBeLessThan(97);
    expect(a).toBeCloseTo(91.946, 2);
  });

  // Moves played in an already lost position (the mover's winning chance before the move is below
  // ACCURACY_LOST.below) count ACCURACY_LOST.weight instead of 1, so shuffling in a lost game no longer reads high.
  // Expected numbers worked out once by hand, away from these functions, and rounded to 0.1.
  describe('a move played in a lost position counts less', () => {
    it('all perfect: still exactly 100', () => {
      expect(sideAccuracy(Array.from({ length: 6 }, () => mv(true, 100)), 'player')).toBe(100);
    });
    it('one bad move among good ones: 86.0', () => {
      const moves = [...Array.from({ length: 9 }, () => mv(true, 100)), mv(true, 40)];
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(86.0, 1);
    });
    it('a high score in a lost position beside a low score in a normal one: 42.9', () => {
      const moves = [mv(true, 98, 'middlegame', 4), mv(true, 60, 'middlegame', 50)];
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(42.9, 1);
    });
    it('a low score in a lost position beside a high score in a normal one: 41.4', () => {
      const moves = [mv(true, 20, 'middlegame', 2), mv(true, 90, 'middlegame', 60)];
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(41.4, 1);
    });
    it('every move in a lost position: the plain average of them, 82.9', () => {
      const moves = [95, 90, 100, 85].map((a) => mv(true, a, 'middlegame', 3));
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(82.9, 1);
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(scaledAccuracy(92.5), 6);
    });
    it('a single move in a lost position: 44.9', () => {
      expect(sideAccuracy([mv(true, 72, 'middlegame', 1)], 'player')).toBeCloseTo(44.9, 1);
    });
    it('the border: a winning chance of 10 counts in full (50.2), 9.9 counts less (69.7)', () => {
      expect(sideAccuracy([mv(true, 50, 'middlegame', 10), mv(true, 100)], 'player')).toBeCloseTo(50.2, 1);
      expect(sideAccuracy([mv(true, 50, 'middlegame', 9.9), mv(true, 100)], 'player')).toBeCloseTo(69.7, 1);
    });
    it('a move with a missing or broken number is skipped: 78.0', () => {
      const broken = { ...mv(true, 50), accuracy: Number.NaN, loss: Number.NaN } as MoveRecord;
      const moves = [mv(true, 100), broken, mv(true, 80)];
      expect(sideAccuracy(moves, 'player')).toBeCloseTo(78.0, 1);
      expect(playerAccuracy(moves, 'player')).toBeCloseTo(90, 6);
    });
    it('only broken moves: no number, like an empty list', () => {
      const broken = { ...mv(true, 50), accuracy: Number.NaN, loss: Number.NaN } as MoveRecord;
      expect(sideAccuracy([broken], 'player')).toBeUndefined();
      expect(playerAccuracy([broken], 'player')).toBeUndefined();
      expect(sideAccuracy([], 'player')).toBeUndefined();
    });
  });
  it('by phase, and the other side', () => {
    const moves = [mv(true, 90, 'opening'), mv(false, 50, 'opening'), mv(true, 100, 'endgame')];
    expect(sideAccuracy(moves, 'player', 'opening')).toBeCloseTo(scaledAccuracy(90), 6);
    expect(sideAccuracy(moves, 'player', 'endgame')).toBe(100);
    expect(sideAccuracy(moves, 'player')).toBeCloseTo(scaledAccuracy(95), 6);
    expect(sideAccuracy(moves, 'opponent')).toBeCloseTo(scaledAccuracy(50), 6);
  });
  it('no moves: undefined', () => {
    expect(sideAccuracy([], 'player')).toBeUndefined();
    expect(sideAccuracy([mv(false, 80)], 'player')).toBeUndefined();
    expect(sideAccuracy([mv(true, 80, 'opening')], 'player', 'endgame')).toBeUndefined();
  });
});

// Accuracy must stay on the capped scale: a forced mate counts as the +-10 pawn ceiling, as Lichess does and as the
// curve was fitted. lineValue is for marks only and must never reach the accuracy numbers.
describe('accuracy ignores the mate-aware chance', () => {
  it('a forced mate still reads 97.5 in the accuracy calculation', () => {
    expect(winPercent(undefined, 3)).toBeCloseTo(97.5, 1);
    // a move that keeps a forced mate loses nothing on the capped scale, so it scores 100
    expect(moveAccuracy(Math.max(0, winPercent(undefined, 5) - winPercent(undefined, 3)))).toBe(100);
    // and the mate-aware value, which reads above 97.5, is not what accuracy uses
    expect(lineValue({ mate: 3 })).toBeGreaterThan(97.5);
    expect(lineValue({ mate: 3 })).not.toBe(winPercent(undefined, 3));
  });
});
