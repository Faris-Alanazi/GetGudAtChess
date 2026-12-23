import { describe, expect, it } from 'vitest';
import { pictureOf } from '../../core';
import type { RushPuzzle } from '../../rush/types';
import type { TrainerItem } from '../../trainer/types';
import { keyOf } from './keys';
import { act, begin, type Play } from './play';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const puzzle: RushPuzzle = { id: 'li:1', source: 'lichess', fen: START, solution: ['e2e4'], rating: 800, themes: ['opening'] };
const find = begin({ kind: 'puzzle', id: 'li:1', why: 'level', puzzle }, 0);
const safe = begin({
  kind: 'safe', id: 'safe:g:9', why: 'aim',
  round: { id: 'safe:g:9', gameId: 'g', ply: 9, fen: '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nd4', safe: false, mine: true, replies: ['d8d4'], line: ['d8d4'], cost: 40 },
}, 0);
const look = begin({
  kind: 'look', id: 'look:g:20', why: 'level', level: 1, looks: ['attacks'],
  stretch: {
    id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, endsAtMistake: false, review: false,
    moves: [{ ply: 20, picture: pictureOf('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5')!, isPlayer: false, loss: 0, looks: ['attacks'] }],
  },
} as TrainerItem, 0);
const asked: Play = act(look, { type: 'tick' }, 0);

describe('a whole session by keyboard', () => {
  it('Enter and the space bar press the gold button, whatever it says', () => {
    for (const p of [find, safe, look]) for (const k of ['Enter', ' ']) expect(keyOf(k, p, true)).toBe('gold');
  });
  it('find the move: H for the hint, A for the answer; a rush has neither', () => {
    expect([keyOf('h', find, true), keyOf('A', find, true)]).toEqual([{ type: 'hint' }, { type: 'show' }]);
    expect([keyOf('h', find, false), keyOf('a', find, false)]).toEqual([null, null]);
    expect(keyOf('a', act(find, { type: 'show' }, 0), true)).toBeNull();
  });
  it('safe or not: 1 and 2, then A shows their answer', () => {
    expect([keyOf('1', safe, true), keyOf('2', safe, true)]).toEqual([{ type: 'say', safe: true }, { type: 'say', safe: false }]);
    const reply = act(safe, { type: 'say', safe: false }, 0);
    expect([keyOf('1', reply, true), keyOf('a', reply, true)]).toEqual([null, { type: 'show' }]);
    expect(keyOf('a', safe, true)).toBeNull();
  });
  it('board vision: Esc clears the taps', () => {
    expect(keyOf('Escape', asked, true)).toEqual({ type: 'clear' });
    expect(keyOf('Escape', look, true)).toBeNull();
  });
  it('every other key is left to the board and the page', () => {
    for (const k of ['f', 'b', 't', 'ArrowLeft', '3', 'Tab']) expect(keyOf(k, find, true)).toBeNull();
  });
});
