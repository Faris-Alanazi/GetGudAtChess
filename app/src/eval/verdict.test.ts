// The verdicts: Strong / OK / Needs work only when the gap is bigger than chance could make it.
import { describe, expect, it } from 'vitest';
import type { Matrix, SkillScore } from '../contracts/types';
import { MIN_GAP, strengths, verdictLine, weaknesses, withVerdicts } from './verdict';

const skill = (id: string, value: number | null, se: number, extra: Partial<SkillScore> = {}): SkillScore => ({
  id, name: id, help: '', value, unit: 'percent', n: 300, status: 'ok', higherIsBetter: true, se, ...extra,
});
const matrix = (skills: SkillScore[]): Matrix => ({
  speed: 'all', gamesUsed: 300, umbrellas: [{ id: 'u', name: 'Group', skills }],
  headline: { games: 300, accuracy: 80, mistakesPerGame: { inaccuracy: 1, mistake: 1, blunder: 1, miss: 1 }, lossPerGame: 100, unpunishedShare: 50 },
});
const one = (m: Matrix, id: string) => m.umbrellas[0].skills.find((s) => s.id === id)!;

describe('verdicts against the players the player faces', () => {
  it('a gap bigger than twice the chance margin is Strong or Needs work; a small one is OK', () => {
    const mine = matrix([skill('safety', 90, 1), skill('converting', 60, 1), skill('defending', 50, 4)]);
    const peers = matrix([skill('safety', 80, 1), skill('converting', 70, 1), skill('defending', 45, 4)]);
    const m = withVerdicts(mine, peers);
    expect(one(m, 'safety').verdict).toBe('strong');
    expect(one(m, 'converting').verdict).toBe('needs_work');
    // a gap of 5 with standard errors of 4 each: well within chance
    expect(one(m, 'defending').verdict).toBe('ok');
    expect(one(m, 'defending').yardstick).toMatchObject({ kind: 'peers', label: 'The players you face', value: 45 });
  });

  it('never calls a gap under 3 points a verdict, however sure', () => {
    const m = withVerdicts(matrix([skill('safety', 82, 0.01)]), matrix([skill('safety', 80, 0.01)]));
    expect(MIN_GAP).toBe(3);
    expect(one(m, 'safety').verdict).toBe('ok');
  });

  it('compares some skills with an even result, and some with the player\'s own other games', () => {
    const mine = matrix([
      skill('first_mistake', 70, 2),
      skill('tilt', 30, 3, { breakdown: [{ label: 'Other games', value: 55, unit: 'percent', n: 200 }] }),
    ]);
    const m = withVerdicts(mine, matrix([]));
    expect(one(m, 'first_mistake').yardstick).toMatchObject({ kind: 'even', value: 50 });
    expect(one(m, 'first_mistake').verdict).toBe('strong');
    expect(one(m, 'tilt').yardstick).toMatchObject({ kind: 'self', label: 'Other games', value: 55 });
    expect(one(m, 'tilt').verdict).toBe('needs_work');
  });

  it('gives no verdict without a fair yardstick, with too few examples, or before the peers are worked out', () => {
    const mine = matrix([skill('checkmating', 90, 1), skill('safety', 90, 1, { status: 'early', n: 10 }), skill('converting', 60, 1)]);
    const m = withVerdicts(mine, null);
    expect(one(m, 'checkmating')).toMatchObject({ verdict: null, noVerdict: 'no_yardstick' });
    expect(one(m, 'checkmating').noVerdictWhy).toMatch(/not counted the same way/);
    expect(one(m, 'safety')).toMatchObject({ verdict: null, noVerdict: 'few_examples' });
    expect(one(m, 'converting')).toMatchObject({ verdict: null, noVerdict: 'not_ready' });
  });

  it('lists strengths and weaknesses, the clearest first, and a line per group', () => {
    const mine = matrix([skill('a', 90, 1), skill('b', 99, 1), skill('c', 40, 1), skill('d', 70, 1)]);
    const peers = matrix([skill('a', 80, 1), skill('b', 70, 1), skill('c', 60, 1), skill('d', 70, 1)]);
    const m = withVerdicts(mine, peers);
    expect(strengths(m).map((s) => s.id)).toEqual(['b', 'a']);
    expect(weaknesses(m).map((s) => s.id)).toEqual(['c']);
    expect(verdictLine(m.umbrellas[0])).toBe('2 strong, 1 OK, 1 needs work');
  });
});
