import { describe, expect, it } from 'vitest';
import type { Drill, EngineLine } from '../contracts/types';
import { checkedDrills, drillVerdict } from './drills';

const line = (uci: string, win: number): EngineLine => ({ uci, san: uci, win, pv: [uci], depth: 20 });
const drill: Drill = {
  id: 'g:10', kind: 'mistake', fen: '8/8/8/8/8/8/8/8 w - - 0 1', sideToMove: 'white', acceptedUci: ['e2e4'],
  bestSan: 'e4', playedSan: 'h3', cause: 'missed_shot', tags: [], gameId: 'g', ply: 10, createdAt: 0, box: 0, dueAt: 0, attempts: 0, correct: 0,
};

const five = (wins: number[]) => ['e2e4', 'd2d4', 'c2c4', 'g1f3', 'b1c3'].map((u, i) => line(u, wins[i]));

describe('the deeper check of a mistake position', () => {
  it('right within 2 points of the best, good within 8, and clear once the lines reach a wrong move', () => {
    const c = drillVerdict(drill, five([80, 79, 75, 60, 40]), 'h2h3', 1);
    expect(c).toMatchObject({ clear: true, accepted: ['e2e4', 'd2d4'], good: ['c2c4'] });
  });
  it('is not clear when every listed move is still good (where "good" ends is unknown)', () => {
    expect(drillVerdict(drill, five([60, 59, 58, 56, 55]), 'h2h3', 1)).toMatchObject({ clear: false, why: 'many_good_moves' });
  });
  it('is clear when the engine lists every legal move', () => {
    expect(drillVerdict(drill, [line('e2e4', 80), line('d2d4', 79)], 'h2h3', 1)).toMatchObject({ clear: true });
  });
  it('is not clear when the move the player played turns out fine (right or good)', () => {
    expect(drillVerdict(drill, [line('e2e4', 80), line('h2h3', 75), line('a2a3', 50)], 'h2h3', 1)).toMatchObject({ clear: false, why: 'played_move_is_fine' });
  });
  it('is not clear when the best move found before is no longer right or good', () => {
    expect(drillVerdict(drill, [line('d2d4', 80), line('a2a3', 50)], 'h2h3', 1)).toMatchObject({ clear: false, why: 'best_move_changed' });
  });
  it('only clear positions are practised, with the checked moves as the answer', () => {
    const ok = drillVerdict(drill, five([80, 79, 75, 60, 40]), 'h2h3', 1);
    expect(checkedDrills([drill], { [drill.id]: ok })[0]).toMatchObject({ acceptedUci: ['e2e4', 'd2d4'], goodUci: ['c2c4'] });
    expect(checkedDrills([drill], {})).toEqual([]);
  });
});
