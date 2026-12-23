// Board vision in numbers: piece-by-piece scores, levels, the moves to look at again.
import { describe, expect, it } from 'vitest';
import type { VisionAttempt, VisionLook } from '../contracts/types';
import { dueMoves, scoreOf, visionLevel } from './vision';

let t = 1_000_000;
const att = (look: VisionLook, over: Partial<VisionAttempt> = {}): VisionAttempt => {
  t += 1000;
  return {
    id: `g:${t}:${look}`, at: t, look, gameId: 'g', ply: 10, fen: '', answer: 1, found: 1, missed: 0, wrong: 0, ms: 3000,
    level: 1, source: 'drill', ...over,
  };
};

describe('scores, piece by piece', () => {
  it('counts found pieces against everything that could be right; "Nothing" is one item', () => {
    expect(scoreOf({ answer: 3, found: 2, wrong: 1 })).toEqual({ right: 2, of: 4 });
    expect(scoreOf({ answer: 0, found: 0, wrong: 0 })).toEqual({ right: 1, of: 1 });
    expect(scoreOf({ answer: 0, found: 0, wrong: 2 })).toEqual({ right: 0, of: 3 });
  });
});

describe('levels', () => {
  it('starts at level 1 and says what the next step needs', () => {
    const l = visionLevel([]);
    expect(l.level).toBe(1);
    expect(l.name).toBe('Attacks');
    expect(l.needs[0]).toMatch(/at least 20 times/);
  });

  it('moves up a level once a look is 85% right over 20 answers', () => {
    const a = Array.from({ length: 20 }, () => att('attacks'));
    expect(visionLevel(a).level).toBe(2);
    const b = [...a, ...Array.from({ length: 20 }, (_, i) => att('danger', { found: i < 10 ? 0 : 1, missed: i < 10 ? 1 : 0 }))];
    const l = visionLevel(b);
    expect(l.level).toBe(2);
    expect(l.needs[0]).toMatch(/Now 50%/);
  });

  it('the speed levels need all three looks of a move in under 10, then 5 seconds', () => {
    const scans: VisionAttempt[] = [];
    for (let k = 0; k < 20; k++) {
      t += 700_000; // a new sitting for each move
      for (const look of ['attacks', 'danger', 'protection'] as VisionLook[]) scans.push(att(look, { ply: 100 + k, ms: 2500 }));
    }
    const l = visionLevel(scans);
    expect(l.scan.seconds).toBeCloseTo(7.5, 5);
    expect(l.passed).toBe(4);
    expect(l.level).toBe(5);
  });
});

describe('moves to look at again', () => {
  it('a move with a slip comes back after 20 hours; a clean answer later clears it', () => {
    const slip = att('attacks', { found: 0, missed: 1, ply: 21 });
    expect(dueMoves([slip], slip.at + 3600_000)).toEqual([]);
    expect(dueMoves([slip], slip.at + 21 * 3600_000)).toEqual([{ gameId: 'g', ply: 21, at: slip.at }]);
    const fixed = att('attacks', { ply: 21 });
    expect(dueMoves([slip, fixed], fixed.at + 30 * 3600_000)).toEqual([]);
  });
});
