import { describe, expect, it } from 'vitest';
import { takeBackLine, takeBackOf, type PlyLog } from './takeBack';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

// The player plays white: e4 (the player's clock 300 s -> 298 s), e5 (the bot's 300 s -> 296 s), then Nf3.
const plies: PlyLog[] = [
  { by: 'white', fenBefore: START, clocksBefore: { white: 300_000, black: 300_000 } },
  { by: 'black', fenBefore: AFTER_E4, clocksBefore: { white: 301_000, black: 300_000 } },
  { by: 'white', fenBefore: AFTER_E5, clocksBefore: { white: 301_000, black: 299_000 } },
];

describe('taking a move back', () => {
  it('the bot has not answered yet: one ply back, the player\'s clock as before the player\'s move', () => {
    expect(takeBackOf(plies, 'white')).toEqual({ undo: 1, fen: AFTER_E5, clocks: { white: 301_000, black: 299_000 } });
  });

  it('the bot has answered: both plies back, both clocks as before the player\'s move', () => {
    expect(takeBackOf(plies.slice(0, 2), 'white')).toEqual({ undo: 2, fen: START, clocks: { white: 300_000, black: 300_000 } });
  });

  it('nothing to take back before the player\'s first move', () => {
    expect(takeBackOf([], 'white')).toBeNull();
    // the player plays black and the bot has made only its first move
    expect(takeBackOf(plies.slice(0, 1), 'black')).toBeNull();
  });

  it('the player plays black: the player\'s move and the bot answer go back together', () => {
    expect(takeBackOf(plies, 'black')).toEqual({ undo: 2, fen: AFTER_E4, clocks: { white: 301_000, black: 300_000 } });
  });

  it('the clocks returned are a copy (the log is not changed)', () => {
    const t = takeBackOf(plies, 'white')!;
    t.clocks.white = 0;
    expect(plies[2].clocksBefore.white).toBe(301_000);
  });

  it('the line while playing', () => {
    expect(takeBackLine(0)).toBeNull();
    expect(takeBackLine(2)).toBe('Take-backs: 2. This game will not count in your progress.');
  });
});
