// "Your longest think went to a move where several moves were equally good": said only when all of it is true.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { longestThink, thinkWords } from './longThink';

const RAPID = { speed: 'rapid', baseSeconds: 600 } as GameRecord;

/** A game of 14 moves of his (White), 6 seconds each; move 9 takes `long` seconds. The rest of `m9` changes that move. */
function played(m9: Partial<MoveRecord>, usual = 6): GameAnalysis {
  const moves: MoveRecord[] = [];
  for (let n = 1; n <= 14; n++) {
    const base = { moveNumber: n, winBefore: 55, winAfter: 54, loss: 1, secondWin: 40, timeSpent: usual, decided: false };
    moves.push({ ...base, ply: 2 * n - 1, isPlayer: true, ...(n === 9 ? m9 : {}) } as MoveRecord);
    // the opponent thinks for minutes: that is not his longest think
    moves.push({ ...base, ply: 2 * n, isPlayer: false, timeSpent: 200, secondWin: 55 } as MoveRecord);
  }
  return { moves } as GameAnalysis;
}
const lines = (...win: number[]) => win.map((w) => ({ win: w })) as MoveRecord['lines'];
const EASY = { timeSpent: 60, winBefore: 55, secondWin: 53, loss: 0.5 };

describe('his longest think', () => {
  it('is told when it went to a move where another move was as good', () => {
    expect(longestThink(RAPID, played(EASY))).toEqual({ ply: 17, moveNumber: 9, seconds: 60, several: false });
  });
  it('says "several" only when the engine looked at three moves and all three were as good', () => {
    expect(longestThink(RAPID, played({ ...EASY, lines: lines(55, 54, 53) }))?.several).toBe(true);
    expect(longestThink(RAPID, played({ ...EASY, lines: lines(55, 54, 40) }))?.several).toBe(false);
    expect(longestThink(RAPID, played({ ...EASY, lines: lines(55, 54) }))?.several).toBe(false);
  });
  it('is not told when there was one good move to find: then the time was well spent', () => {
    expect(longestThink(RAPID, played({ ...EASY, secondWin: 45 }))).toBeNull();
    expect(longestThink(RAPID, played({ ...EASY, secondWin: undefined }))).toBeNull();
  });
  it('is not told when he still went wrong after it: then the choice was not easy for him', () => {
    expect(longestThink(RAPID, played({ ...EASY, loss: 12 }))).toBeNull();
  });
  it('is not told in a game that was already decided, where every move is as good', () => {
    expect(longestThink(RAPID, played({ ...EASY, winBefore: 98, secondWin: 98, decided: true }))).toBeNull();
  });
  it('is not told when it was not really long: a small part of the clock, or close to his usual move', () => {
    expect(longestThink(RAPID, played({ ...EASY, timeSpent: 40 }))).toBeNull(); // 7% of 10 minutes
    expect(longestThink(RAPID, played(EASY, 25))).toBeNull(); // twice his usual 25 seconds
    expect(longestThink({ speed: 'blitz', baseSeconds: 180 } as GameRecord, played({ ...EASY, timeSpent: 20 }, 3))).not.toBeNull();
  });
  it('is not told without a clock, in a daily game, or from a handful of moves', () => {
    expect(longestThink({ speed: 'rapid', baseSeconds: 0 } as GameRecord, played(EASY))).toBeNull();
    expect(longestThink({ speed: 'daily', baseSeconds: 86400 } as GameRecord, played({ ...EASY, timeSpent: 80000 }))).toBeNull();
    expect(longestThink(RAPID, { moves: played(EASY).moves.slice(0, 18) } as GameAnalysis)).toBeNull();
    expect(longestThink(RAPID, played({ ...EASY, timeSpent: undefined }))).toBeNull();
  });
});

describe('the longest think in words', () => {
  it('stands around the link to the move', () => {
    expect(thinkWords({ ply: 17, moveNumber: 9, seconds: 53.4, several: true })).toEqual(['Longest think: ', 'move 9', ', 53 seconds. Several moves were equally good there.']);
    expect(thinkWords({ ply: 17, moveNumber: 9, seconds: 53.4, several: false })[2]).toBe(', 53 seconds. Two moves were equally good there.');
  });
  it('gives minutes from one minute on', () => {
    const time = (seconds: number) => thinkWords({ ply: 1, moveNumber: 1, seconds, several: true })[2];
    expect(time(60)).toContain(', 1 minute. ');
    expect(time(84.6)).toContain(', 1 min 25 s. ');
    expect(time(59.7)).toContain(', 1 minute. ');
    expect(time(120)).toContain(', 2 minutes. ');
  });
});
