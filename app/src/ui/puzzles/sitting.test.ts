import { describe, expect, it } from 'vitest';
import type { RushPuzzle } from '../../rush/types';
import type { PuzzleItem, Session, TrainerMode } from '../../trainer/types';
import { usedAt } from './clock';
import type { Act } from './play';
import { beginSitting, isLastOne, numberOf, step, type Sitting, type Step } from './sitting';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const puzzle = (n: number): PuzzleItem => {
  const p: RushPuzzle = { id: `li:${n}`, source: 'lichess', fen: START, solution: ['e2e4'], rating: 800, themes: ['opening'] };
  return { kind: 'puzzle', id: p.id, why: 'level', puzzle: p };
};
const session = (mode: TrainerMode, total: number | null): Session => ({
  mode, aims: [], total, next: (done) => (total === null || done.length < total ? puzzle(done.length) : null),
});
const RIGHT: Act = { type: 'move', uci: 'e2e4' };
const WRONG: Act = { type: 'move', uci: 'a2a4' };
/** Each step with the moment it happens at. */
const go = (s: Session, from: Sitting, ...steps: [number, Step | Act][]): Sitting =>
  steps.reduce((x, [at, e]) => step(x, s, 'type' in e && (e.type === 'next' || e.type === 'clock' || e.type === 'stop') ? e as Step : { type: 'act', act: e as Act }, at), from);

describe('the clock of a sitting', () => {
  const rush = session('rush', null);
  const start = beginSitting(rush, 180_000, 1000)!;

  it('stands still from the moment a puzzle is judged until he goes on, however long he reads', () => {
    const solved = go(rush, start, [6000, RIGHT]);
    expect(usedAt(solved.clock, 6000)).toBe(5000);
    expect(usedAt(solved.clock, 600_000)).toBe(5000);
    // ten minutes later the clock still asks for nothing
    expect(step(solved, rush, { type: 'clock' }, 600_000)).toBe(solved);
    const next = go(rush, solved, [600_000, { type: 'next' }]);
    expect(usedAt(next.clock, 602_000)).toBe(7000);
    expect(next.item.id).toBe('li:1');
  });

  it('a wrong answer stops it at once, also while his move still stands on the board', () => {
    const s = go(rush, start, [3000, WRONG]);
    expect(s.play).toMatchObject({ phase: 'mark' });
    expect(usedAt(s.clock, 90_000)).toBe(2000);
    const over = go(rush, s, [3800, { type: 'tick' }]);
    expect(usedAt(over.clock, 90_000)).toBe(2000);
    // the same answer, not a second one, and with the board as he left it
    expect(over.done).toHaveLength(1);
    expect(over.done[0].play).toBe(over.play);
  });

  it('ends the rush when the time is over; a move that comes later does not count', () => {
    expect(step(start, rush, { type: 'clock' }, 180_999)).toBe(start);
    expect(step(start, rush, { type: 'clock' }, 181_000).ended).toBe('time');
    const late = go(rush, start, [181_500, RIGHT]);
    expect([late.ended, late.done.length, usedAt(late.clock, 200_000)]).toEqual(['time', 0, 180_500]);
  });

  it('without a limit it only adds up the time he played', () => {
    const s = session('mistakes', 3);
    const x = go(s, beginSitting(s, null, 0)!, [4000, RIGHT], [50_000, { type: 'next' }], [53_000, RIGHT]);
    expect(usedAt(x.clock, 99_000)).toBe(7000);
    expect(x.ended).toBeUndefined();
  });
});

describe('how a sitting goes on and ends', () => {
  it('nothing to give: no sitting', () => {
    expect(beginSitting(session('safe', 0), null, 0)).toBeNull();
  });

  it('saves one answer for every item, with the time he took', () => {
    const s = session('aim', 2);
    const x = go(s, beginSitting(s, null, 0)!, [900, RIGHT], [950, RIGHT], [2000, { type: 'next' }], [2600, WRONG]);
    expect(x.done.map((d) => [d.item.id, d.result, d.at])).toEqual([['li:0', { ok: true, ms: 900 }, 900], ['li:1', { ok: false, ms: 600, played: 'a2a4' }, 2600]]);
  });

  it('Next does nothing while he still has to answer', () => {
    const s = session('aim', 2);
    const x = beginSitting(s, null, 0)!;
    expect(step(x, s, { type: 'next' }, 10)).toBe(x);
    const mark = go(s, x, [10, WRONG]);
    expect(step(mark, s, { type: 'next' }, 20)).toBe(mark);
  });

  it('after the last item it is over', () => {
    const s = session('aim', 1);
    const x = go(s, beginSitting(s, null, 0)!, [10, RIGHT]);
    expect([x.ended, isLastOne(x, s)]).toEqual([undefined, true]);
    expect(go(s, x, [20, { type: 'next' }]).ended).toBe('all');
  });

  it('the minutes of a part are over: the question on the board is the last one, and he can take his time for it', () => {
    const mix = session('today', null);
    const x = beginSitting(mix, null, 0)!;
    // still thinking: nothing is taken away from him
    expect(isLastOne(x, mix, true)).toBe(false);
    expect(go(mix, x, [900_000, { type: 'next', out: true }])).toBe(x);
    const y = go(mix, x, [900_000, RIGHT]);
    expect([y.done.length, isLastOne(y, mix, true), isLastOne(y, mix)]).toEqual([1, true, false]);
    expect(go(mix, y, [900_100, { type: 'next', out: true }]).ended).toBe('time');
    // there is time: the next one comes
    expect(go(mix, y, [900_100, { type: 'next' }]).item.id).toBe('li:1');
  });

  it('a rush ends with the third wrong answer, once he has seen it; other sittings go on', () => {
    const three = (s: Session) => go(s, beginSitting(s, null, 0)!,
      [1, WRONG], [2, { type: 'tick' }], [3, { type: 'next' }], [4, WRONG], [5, { type: 'tick' }], [6, { type: 'next' }], [7, WRONG], [8, { type: 'tick' }]);
    const rush = session('rush', null);
    const x = three(rush);
    expect([x.ended, isLastOne(x, rush)]).toEqual([undefined, true]);
    expect(go(rush, x, [9, { type: 'next' }]).ended).toBe('strikes');
    const aim = session('aim', 10);
    expect(isLastOne(three(aim), aim)).toBe(false);
    expect(go(aim, three(aim), [9, { type: 'next' }]).ended).toBeUndefined();
  });

  it('he ends it himself: what he did stays, and nothing happens after it', () => {
    const s = session('aim', 5);
    const x = go(s, beginSitting(s, null, 0)!, [10, RIGHT], [20, { type: 'next' }], [30, { type: 'stop' }]);
    expect([x.ended, x.done.length]).toEqual(['stopped', 1]);
    expect(go(s, x, [40, RIGHT], [50, { type: 'next' }])).toBe(x);
  });

  it('says which item of how many is on the board', () => {
    const s = session('aim', 3);
    const x = beginSitting(s, null, 0)!;
    const y = go(s, x, [10, RIGHT]);
    expect([numberOf(x), numberOf(y), numberOf(go(s, y, [20, { type: 'next' }]))]).toEqual([1, 1, 2]);
  });
});
