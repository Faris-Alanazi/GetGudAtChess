import { describe, expect, it } from 'vitest';
import type { Color } from '../contracts/types';
import { evenness, mixups, sideProgress } from './progress';
import { buildSkill } from './skill';
import { ALL_SQUARES } from './squares';
import { MAX_MS } from './timing';
import type { NotationAnswer } from './types';

const DAY = 24 * 3600_000;
const NOW = new Date(2026, 11, 20, 12).getTime();
const sq = (target: string, ms: number, at: number, side: Color = 'black', extra: Partial<NotationAnswer> = {}): NotationAnswer =>
  ({ mode: 'square', target, side, ms, ok: true, at, ...extra });

// ten days ago: 14 squares slow (2 s against 1 s); yesterday he practised 5 of them until they were near his target
const slow14 = ALL_SQUARES.filter((_, i) => i % 4 === 1).slice(0, 14);
const old = ALL_SQUARES.map((s, i) => sq(s, slow14.includes(s) ? 2000 : 1000, NOW - 10 * DAY + i));
const fixed = slow14.slice(0, 5);
const recent = fixed.flatMap((s, i) => [0, 1, 2, 3].map((k) => sq(s, 1000, NOW - DAY + 10 * i + k)));
const answers = [...old, ...recent];

describe('is he improving?', () => {
  it('one plain line per side: the squares still slow, against last week', () => {
    const p = sideProgress(answers, 'black', NOW);
    expect(p.slow).toHaveLength(9);
    expect(p.slowWeekAgo).toBe(14);
    expect(p.line).toBe("Black's view: 9 squares still slow, down from 14 last week.");
  });

  it('the other cases of the line', () => {
    expect(sideProgress(answers, 'white', NOW).line).toBe("White's view: not trained yet.");
    expect(sideProgress(old.slice(0, 23), 'black', NOW).line).toBe("Black's view: 23 of 64 squares tried so far.");
    expect(sideProgress(old, 'black', NOW).line).toBe("Black's view: 14 squares still slow, the same as last week.");
    // all new: nothing from a week ago to compare with
    expect(sideProgress(old, 'black', NOW - 9 * DAY).line).toBe("Black's view: 14 squares still slow.");
    const even = ALL_SQUARES.map((s, i) => sq(s, 1000, NOW - DAY + i));
    expect(sideProgress(even, 'black', NOW).line).toBe("Black's view: no square is slow now.");
    const worse = [...old, ...ALL_SQUARES.filter((s) => !slow14.includes(s)).slice(0, 3).flatMap((s, i) => [0, 1, 2, 3].map((k) => sq(s, 3000, NOW - DAY + 10 * i + k)))];
    expect(sideProgress(worse, 'black', NOW).line).toBe("Black's view: 17 squares still slow, up from 14 last week.");
  });

  it('evenness: his slowest 10% of squares against his fastest 10%', () => {
    expect(evenness(buildSkill(answers, 'black'))).toEqual({ slowMs: 2000, fastMs: 1000 });
    expect(evenness(buildSkill(old.slice(0, 9), 'black'))).toBeNull();
  });

  it('mastered: near his target, few misses lately, and at least 5 answers', () => {
    const p = sideProgress(answers, 'black', NOW);
    expect(p.mastered.sort()).toEqual([...fixed].sort());
    // a miss among them: not mastered until he gets it right again a few times
    const missed = [...answers, sq(fixed[0], 1000, NOW, 'black', { ok: false, picked: 'h8' })];
    expect(sideProgress(missed, 'black', NOW).mastered).not.toContain(fixed[0]);
  });

  it('the squares he mixes up, most often first, per side', () => {
    const miss = (target: string, picked: string, side: Color = 'white'): NotationAnswer => sq(target, 900, NOW, side, { ok: false, picked });
    const list = [
      miss('d5', 'e5'), miss('c4', 'c5'), miss('d5', 'e5'), miss('d5', 'e5'), miss('a1', 'h8', 'black'),
      sq('f3', MAX_MS, NOW, 'white', { ok: false, timeout: true }), sq('g3', 900, NOW, 'white', { ok: false }),
    ];
    expect(mixups(list, 'white')).toEqual([{ asked: 'd5', picked: 'e5', times: 3 }, { asked: 'c4', picked: 'c5', times: 1 }]);
    expect(mixups(list, 'black')).toEqual([{ asked: 'a1', picked: 'h8', times: 1 }]);
  });
});
