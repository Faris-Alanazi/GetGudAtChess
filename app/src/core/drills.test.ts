import { describe, expect, it } from 'vitest';
import { checkedDrills, drillsFromAnalysis, gradeDrill, orderDueDrills, reconcileDrills, uncheckedDrills } from './drills';
import { DRILL_CHECK } from '../contracts/config';
import type { Drill, DrillCheck, GameAnalysis, LedgerEvent, MoveRecord } from '../contracts/types';

const DAY = 86_400_000;
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('drills', () => {
  const ev = (ply: number, cost: number, bestUci?: string) =>
    ({
      id: `g:${ply}`, gameId: 'g', ply, cost, bestUci, bestSan: 'Bb5', playedSan: 'h3', fenBefore: FEN,
      cause: 'quiet_mistake', tags: [],
    }) as unknown as LedgerEvent;
  const a = {
    ledger: [ev(5, 15, 'f1b5'), ev(7, 8, 'f1c4'), ev(9, 30)],
    moves: [
      {
        ply: 5,
        lines: [{ uci: 'f1b5', win: 60 }, { uci: 'f1c4', win: 58.5 }, { uci: 'd2d4', win: 50 }],
      } as unknown as MoveRecord,
    ],
  } as unknown as GameAnalysis;

  it('one drill per costly mistake with a best move', () => {
    const d = drillsFromAnalysis(a, 1000);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      id: 'g:5', acceptedUci: ['f1b5', 'f1c4'], sideToMove: 'white', box: 0, dueAt: 1000, attempts: 0,
    });
  });
  it('a drill keeps the precise kind of its mistake', () => {
    const withSpot = { ...a, ledger: [{ ...ev(5, 15, 'f1b5'), spot: 'chance.free_piece' }] } as unknown as GameAnalysis;
    expect(drillsFromAnalysis(withSpot, 0)[0].spot).toBe('chance.free_piece');
    expect(drillsFromAnalysis(a, 0)[0].spot).toBeUndefined();
  });
  it('gradeDrill', () => {
    const d = drillsFromAnalysis(a, 0)[0];
    const r1 = gradeDrill(d, true, 4000, 0);
    expect(r1).toMatchObject({ box: 1, dueAt: DAY, attempts: 1, correct: 1, lastMs: 4000 });
    const r2 = gradeDrill({ ...r1, box: 5 }, true, 1, 0);
    expect(r2.box).toBe(5);
    expect(r2.dueAt).toBe(35 * DAY);
    const r3 = gradeDrill({ ...r1, box: 4 }, false, 1, 10);
    expect(r3).toMatchObject({ box: 1, dueAt: 10 + DAY, correct: 1, attempts: 2 });
  });
});

describe('orderDueDrills', () => {
  const d = (id: string, cause: string) => ({ id, cause }) as unknown as Drill;
  it('serves top problems first, then the most costly, then the newest', () => {
    const cost: Record<string, number> = { a: 10, b: 40, c: 25, d: 25, e: 90 };
    const at: Record<string, number> = { a: 1, b: 1, c: 1, d: 2, e: 5 };
    const out = orderDueDrills(
      [d('a', 'hung_piece'), d('b', 'missed_shot'), d('c', 'hung_piece'), d('d', 'missed_shot'), d('e', 'opening_slip')],
      { topCauses: ['hung_piece', 'missed_shot'], costOf: (x) => cost[x.id], playedAt: (x) => at[x.id] },
    );
    expect(out.map((x) => x.id)).toEqual(['b', 'd', 'c', 'a', 'e']);
  });

  it('with weak spots given, the positions of those spots come first, whatever their broad cause', () => {
    const s = (id: string, cause: string, spot?: string) => ({ id, cause, spot }) as unknown as Drill;
    const cost: Record<string, number> = { a: 10, b: 40, c: 25, d: 99 };
    const out = orderDueDrills(
      [s('a', 'opening_slip', 'safe.into_take'), s('b', 'hung_piece', 'safe.fork'), s('c', 'quiet_mistake', 'safe.into_take'), s('d', 'hung_piece')],
      { topCauses: ['hung_piece'], topSpots: ['safe.into_take'], costOf: (x) => cost[x.id], playedAt: () => 0 },
    );
    expect(out.map((x) => x.id)).toEqual(['c', 'a', 'd', 'b']);
  });
});

describe('uncheckedDrills: mistake positions still waiting for the deeper check', () => {
  const d = (id: string) => ({ id }) as unknown as Drill;
  const check = (id: string, over: Partial<DrillCheck> = {}) =>
    ({ id, version: DRILL_CHECK.version, nodes: DRILL_CHECK.nodes, checkedAt: 1, clear: true, accepted: [], good: [], lines: [], ...over }) as DrillCheck;

  it('counts the positions without a check, and those checked with older rules or a smaller search', () => {
    const drills = [d('a'), d('b'), d('c'), d('d')];
    const checks = { a: check('a'), b: check('b', { version: DRILL_CHECK.version - 1 }), c: check('c', { nodes: DRILL_CHECK.nodes - 1 }) };
    expect(uncheckedDrills(drills, checks)).toBe(3);
  });

  it('is 0 once every position is checked, also when none of them turned out clear', () => {
    expect(uncheckedDrills([d('a'), d('b')], { a: check('a'), b: check('b', { clear: false, why: 'many_good_moves' }) })).toBe(0);
    expect(uncheckedDrills([], {})).toBe(0);
  });
});

describe('reconcileDrills: a game\'s mistake positions follow its new list of costly moves', () => {
  const ev = (ply: number, cost: number, bestUci: string | undefined, bestSan = 'Bb5') =>
    ({
      id: `g:${ply}`, gameId: 'g', ply, cost, bestUci, bestSan, playedSan: 'h3', fenBefore: FEN, cause: 'quiet_mistake', tags: [],
    }) as unknown as LedgerEvent;
  const analysis = (ledger: LedgerEvent[]) => ({ gameId: 'g', ledger, moves: [] }) as unknown as GameAnalysis;
  const practised = (d: Drill): Drill => ({ ...d, box: 3, dueAt: 9 * DAY, attempts: 4, correct: 3, lastMs: 2500, createdAt: 5 });
  const made = practised(drillsFromAnalysis(analysis([ev(5, 15, 'f1b5')]), 5)[0]);

  it('retires a drill whose move is no longer costly, keeping its practice history', () => {
    const out = reconcileDrills(analysis([ev(5, 4, 'f1b5')]), [made], 100);
    expect(out.retired).toBe(1);
    expect(out.changed).toEqual([{ ...made, retired: true }]);
  });
  it('retires it too when the move has no best move or no event any more', () => {
    expect(reconcileDrills(analysis([ev(5, 30, undefined)]), [made], 100).changed[0].retired).toBe(true);
    expect(reconcileDrills(analysis([]), [made], 100).changed[0].retired).toBe(true);
  });
  it('un-retires a drill whose move is costly again', () => {
    const out = reconcileDrills(analysis([ev(5, 15, 'f1b5')]), [{ ...made, retired: true }], 100);
    expect(out.changed).toEqual([made]);
    expect(out.changed[0]).not.toHaveProperty('retired');
  });
  it('gives a drill whose best move changed the new answer, as a new drill gets it, and keeps its history', () => {
    const out = reconcileDrills(analysis([ev(5, 15, 'f1c4', 'Bc4')]), [{ ...made, goodUci: ['d2d4'] }], 100);
    expect(out.newAnswer).toEqual(['g:5']);
    expect(out.changed).toEqual([{ ...made, acceptedUci: ['f1c4'], bestSan: 'Bc4' }]);
  });
  it('takes the weak-spot label from the new analysis even when the answer stays the same', () => {
    const spotted = (spot: string) => ({ ...ev(5, 15, 'f1b5'), spot }) as unknown as LedgerEvent;
    const old = { ...made, spot: 'threat.ignored' } as Drill;
    const out = reconcileDrills(analysis([spotted('chance.fork')]), [old], 100);
    expect(out.changed).toEqual([{ ...made, spot: 'chance.fork' }]);
    expect(out.newAnswer).toEqual([]);
    // a label the new analysis no longer gives is removed
    const gone = reconcileDrills(analysis([ev(5, 15, 'f1b5')]), [old], 100);
    expect(gone.changed).toEqual([made]);
    expect(gone.changed[0]).not.toHaveProperty('spot');
    // and the same label changes nothing
    expect(reconcileDrills(analysis([spotted('threat.ignored')]), [old], 100).changed).toEqual([]);
  });
  it('changes nothing for a drill still costly with the same answer, for other games, and for drills the coach saved', () => {
    const coach = { ...made, id: 'coach:g:7', ply: 7 };
    const other = { ...made, id: 'h:5', gameId: 'h' };
    const out = reconcileDrills(analysis([ev(5, 15, 'f1b5')]), [made, coach, other], 100);
    expect(out).toEqual({ changed: [], retired: 0, newAnswer: [] });
  });
  it('a retired drill is neither practised nor waits for the deeper check', () => {
    const check = { id: 'g:5', version: DRILL_CHECK.version, nodes: DRILL_CHECK.nodes, clear: true, accepted: ['f1b5'], good: [] } as unknown as DrillCheck;
    expect(checkedDrills([{ ...made, retired: true }], { 'g:5': check })).toEqual([]);
    expect(uncheckedDrills([{ ...made, retired: true }], {})).toBe(0);
  });
});
