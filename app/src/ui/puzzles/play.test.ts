import { describe, expect, it } from 'vitest';
import type { VisionLook } from '../../contracts/types';
import { pictureOf, type Stretch } from '../../core';
import type { RushPuzzle } from '../../rush/types';
import type { LookItem, PuzzleItem, SafeItem, TrainerItem } from '../../trainer/types';
import { act, begin, isOver, resultOf, rushRunOf, scoreOf, settled, signOf, strikesOf, waitOf, type Act, type Taken } from './play';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const puzzle = (id: string): RushPuzzle => ({ id, source: 'lichess', fen: START, solution: ['e2e4'], rating: 800, themes: ['opening'] });
const find: PuzzleItem = { kind: 'puzzle', id: 'li:1', why: 'level', puzzle: puzzle('li:1') };
const safe: SafeItem = {
  kind: 'safe', id: 'safe:g:9', why: 'aim',
  round: { id: 'safe:g:9', gameId: 'g', ply: 9, fen: '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nd4', safe: false, mine: true, replies: ['d8d4'], line: ['d8d4'], cost: 40 },
};
const looks: VisionLook[] = ['attacks', 'danger'];
const stretch: Stretch = {
  id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, endsAtMistake: false, review: false,
  moves: [{ ply: 20, picture: pictureOf('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5')!, isPlayer: false, loss: 0, looks }],
};
const look: LookItem = { kind: 'look', id: 'look:g:20', why: 'level', stretch, looks, level: 2 };

describe('one item on the board, whatever its kind', () => {
  it('find the move: over with the right move', () => {
    const p = begin(find, 0);
    expect([isOver(p), resultOf(p), waitOf(p)]).toEqual([false, null, null]);
    const q = act(p, { type: 'move', uci: 'e2e4' }, 900);
    expect(isOver(q)).toBe(true);
    expect(resultOf(q)).toEqual({ ok: true, ms: 900 });
  });

  it('find the move: a wrong move is judged before the answer is out', () => {
    const p = act(begin(find, 0), { type: 'move', uci: 'a2a4' }, 500);
    expect(resultOf(p)).toEqual({ ok: false, ms: 500, played: 'a2a4' });
    expect(isOver(p)).toBe(false);
    expect(waitOf(p)).toBeGreaterThan(0);
    expect(isOver(act(p, { type: 'tick' }, 1300))).toBe(true);
    // looked at again later, it is over from the start
    expect(isOver(settled(p))).toBe(true);
    expect(settled(act(p, { type: 'tick' }, 1300))).toEqual(act(p, { type: 'tick' }, 1300));
  });

  it('a hint and "Show the answer"', () => {
    const h = act(begin(find, 0), { type: 'hint' }, 100);
    expect(resultOf(act(h, { type: 'move', uci: 'e2e4' }, 200))).toEqual({ ok: false, ms: 200, hint: true });
    expect(resultOf(act(begin(find, 0), { type: 'show' }, 300))).toEqual({ ok: false, ms: 300 });
  });

  it('safe or not: two steps when the move is not safe', () => {
    const p = act(begin(safe, 0), { type: 'say', safe: false }, 400);
    expect([isOver(p), resultOf(p)]).toEqual([false, null]);
    const q = act(p, { type: 'move', uci: 'd8d4' }, 900);
    expect(isOver(q)).toBe(true);
    expect(resultOf(q)).toEqual({ ok: true, ms: 400, said: false, sawWhy: true });
    expect(resultOf(act(p, { type: 'show' }, 900))).toEqual({ ok: true, ms: 400, said: false, sawWhy: false });
  });

  it('board vision: one button checks, then goes to the next look; the last check ends it', () => {
    let p = begin(look, 0);
    expect(waitOf(p)).toBeGreaterThan(0);
    p = act(p, { type: 'tick' }, 450);
    p = act(p, { type: 'tap', square: 'd4' }, 600);
    p = act(p, { type: 'check' }, 1450);
    expect([isOver(p), resultOf(p)]).toEqual([false, null]);
    p = act(p, { type: 'check' }, 2000);
    p = act(p, { type: 'check' }, 2500);
    expect(isOver(p)).toBe(true);
    // the knight on d4 was in danger and he tapped nothing
    expect(resultOf(p)).toEqual({ ok: false, ms: 1500 });
    expect(act(p, { type: 'check' }, 3000)).toBe(p);
  });

  it('what does not fit the kind changes nothing', () => {
    const p = begin(find, 0);
    for (const a of [{ type: 'say', safe: true }, { type: 'tap', square: 'e2' }, { type: 'check' }, { type: 'tick' }] as const) expect(act(p, a, 9)).toBe(p);
    const s = begin(safe, 0);
    for (const a of [{ type: 'hint' }, { type: 'move', uci: 'b3d4' }, { type: 'clear' }] as const) expect(act(s, a, 9)).toBe(s);
  });
});

describe('the sound of an answer', () => {
  /** The signs heard along the way, one for every step. */
  const signs = (item: TrainerItem, ...acts: Act[]) => {
    let p = begin(item, 0);
    return acts.map((a) => {
      const q = act(p, a, 1000);
      const sign = signOf(p, q);
      p = q;
      return sign;
    });
  };
  const move = (uci: string): Act => ({ type: 'move', uci });

  it('find the move: one sign when it is judged, none for an answer he asked for', () => {
    expect(signs(find, move('e2e4'))).toEqual(['solved']);
    expect(signs(find, { type: 'hint' }, move('e2e4'))).toEqual([null, 'solved']);
    expect(signs(find, move('a2a4'), { type: 'tick' })).toEqual(['missed', null]);
    expect(signs(find, { type: 'show' })).toEqual([null]);
  });
  it('safe or not: one sign, after the last thing he had to answer', () => {
    expect(signs(safe, { type: 'say', safe: true })).toEqual(['missed']);
    expect(signs(safe, { type: 'say', safe: false }, move('d8d4'))).toEqual([null, 'solved']);
    expect(signs(safe, { type: 'say', safe: false }, move('d8d7'), { type: 'tick' })).toEqual([null, 'missed', null]);
    expect(signs(safe, { type: 'say', safe: false }, { type: 'show' })).toEqual([null, null]);
  });
  it('board vision: one sign for every look he checks', () => {
    expect(signs(look, { type: 'tick' }, { type: 'tap', square: 'd4' }, { type: 'check' }, { type: 'check' }, { type: 'check' })).toEqual([null, null, 'solved', null, 'missed']);
  });
});

describe('a sitting', () => {
  const taken = (item: TrainerItem, ok: boolean, more = {}): Taken => ({ item, result: { ok, ms: 1000, ...more }, at: 5, play: begin(item, 0) });

  it('counts what was right and what was not', () => {
    const done = [taken(find, true), taken(find, false), taken(find, true)];
    expect([scoreOf(done), strikesOf(done)]).toEqual([2, 1]);
  });

  it('a rush is saved the way it always was', () => {
    const done = [taken(find, true), taken({ ...find, puzzle: puzzle('li:2') }, false, { played: 'a2a4' })];
    expect(rushRunOf({ startedAt: 7000, clock: 'clock3', aims: ['chance.fork'], ms: 65_000, done })).toEqual({
      id: 'rush-7000', at: 7000, mode: 'clock3', focus: ['chance.fork'], score: 1, strikes: 1, ms: 65_000,
      items: [
        { puzzleId: 'li:1', source: 'lichess', themes: ['opening'], rating: 800, ok: true, ms: 1000, fen: START, solution: ['e2e4'] },
        { puzzleId: 'li:2', source: 'lichess', themes: ['opening'], rating: 800, ok: false, ms: 1000, fen: START, solution: ['e2e4'], played: 'a2a4' },
      ],
    });
  });
});
