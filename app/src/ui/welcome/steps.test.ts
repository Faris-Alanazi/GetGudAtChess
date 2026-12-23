// The welcome steps: who sees them, where they start, and which games the engine checks first.
import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../../contracts/types';
import { batchChoices, firstBatch, firstStep, needsWelcome } from './steps';

const T0 = new Date(2027, 2, 10, 12, 0).getTime();
const HOUR = 3_600_000;

function game(id: string, o: Partial<GameRecord> = {}): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt: T0, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
    result: 'win', termination: 'resignation', plyCount: 40, ...o,
  };
}

describe('needsWelcome', () => {
  it('is for a fresh copy: no games, and the steps were not finished or skipped', () => {
    expect(needsWelcome({}, 0)).toBe(true);
    expect(needsWelcome({ welcomeDone: true }, 0)).toBe(false);
    expect(needsWelcome({}, 12)).toBe(false);
  });
});

describe('firstStep', () => {
  it('starts with the name when there are no games', () => {
    expect(firstStep({ games: 0, analysed: 0, running: false, goalSet: false })).toBe('name');
  });
  it('goes to checking when the games are in but none is checked', () => {
    expect(firstStep({ games: 80, analysed: 0, running: false, goalSet: false })).toBe('check');
  });
  it('goes to the goal once checking has started or some games are checked', () => {
    expect(firstStep({ games: 80, analysed: 0, running: true, goalSet: false })).toBe('goal');
    expect(firstStep({ games: 80, analysed: 5, running: false, goalSet: false })).toBe('goal');
  });
  it('is done when a goal is set too', () => {
    expect(firstStep({ games: 80, analysed: 5, running: false, goalSet: true })).toBe('done');
  });
});

describe('firstBatch', () => {
  const games = [
    game('blitz-old', { playedAt: T0 - 9 * HOUR }),
    game('bullet-new', { playedAt: T0 - 1 * HOUR, speed: 'bullet' }),
    game('rapid-new', { playedAt: T0 - 2 * HOUR, speed: 'rapid' }),
    game('short', { playedAt: T0 - 3 * HOUR, plyCount: 6 }),
    game('blitz-mid', { playedAt: T0 - 4 * HOUR }),
    game('empty', { playedAt: T0, plyCount: 0 }),
  ];
  it('takes the newest games that count for the weak spots first (blitz and rapid, long enough)', () => {
    expect(firstBatch(games, 2)).toEqual(['rapid-new', 'blitz-mid']);
    expect(firstBatch(games, 3)).toEqual(['rapid-new', 'blitz-mid', 'blitz-old']);
  });
  it('fills up with the newest other games, and never takes a game without moves', () => {
    expect(firstBatch(games, 4)).toEqual(['rapid-new', 'blitz-mid', 'blitz-old', 'bullet-new']);
    expect(firstBatch(games, 50)).toEqual(['rapid-new', 'blitz-mid', 'blitz-old', 'bullet-new', 'short']);
  });
});

describe('batchChoices', () => {
  it('offers the latest 50, the latest 200 and all, leaving out a choice that would be the same', () => {
    expect(batchChoices(1240)).toEqual([
      { value: 50, label: 'Latest 50' }, { value: 200, label: 'Latest 200' }, { value: 1240, label: 'All 1240' },
    ]);
    expect(batchChoices(120)).toEqual([{ value: 50, label: 'Latest 50' }, { value: 120, label: 'All 120' }]);
    expect(batchChoices(50)).toEqual([{ value: 50, label: 'All 50' }]);
    expect(batchChoices(7)).toEqual([{ value: 7, label: 'All 7' }]);
  });
});
