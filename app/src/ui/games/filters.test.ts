// The filters of the games list live in the address, so Back from a game finds the list as he left it.
import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../../contracts/types';
import { matches, readFilters, withFilter } from './filters';

const read = (s: string) => readFilters(new URLSearchParams(s));
const game = (o: Partial<GameRecord>): GameRecord => ({ source: 'chesscom', speed: 'rapid', result: 'loss', ...o }) as GameRecord;

describe('the filters in the address', () => {
  it('are all open without any', () => {
    expect(read('')).toEqual({ from: 'all', speed: 'all', result: 'all', why: 'all' });
  });
  it('are read from the address, and a word that means nothing is ignored', () => {
    expect(read('result=loss&why=slip')).toMatchObject({ result: 'loss', why: 'slip' });
    expect(read('from=here&speed=blitz')).toMatchObject({ from: 'here', speed: 'blitz' });
    expect(read('result=lost&why=bad&speed=__proto__')).toEqual(read(''));
  });
  it('a reason counts only among the losses', () => {
    expect(read('why=slip').why).toBe('all');
    expect(read('result=win&why=slip').why).toBe('all');
  });
  it('are written one at a time; "all" leaves the address, and the rest of it stays', () => {
    const q = withFilter(new URLSearchParams('tab=games&speed=blitz'), 'result', 'loss');
    expect(q.toString()).toBe('tab=games&speed=blitz&result=loss');
    expect(withFilter(q, 'speed', 'all').toString()).toBe('tab=games&result=loss');
  });
  it('leaving the losses forgets the reason', () => {
    const q = new URLSearchParams('result=loss&why=time');
    expect(withFilter(q, 'result', 'win').toString()).toBe('result=win');
    expect(withFilter(q, 'result', 'all').toString()).toBe('');
    expect(q.toString()).toBe('result=loss&why=time');
  });
});

describe('a game against the filters', () => {
  it('has to pass every one of them', () => {
    expect(matches(game({}), read('result=loss&speed=rapid&from=chesscom'), 'slip')).toBe(true);
    expect(matches(game({}), read('result=win'), 'slip')).toBe(false);
    expect(matches(game({}), read('speed=blitz'), 'slip')).toBe(false);
    expect(matches(game({}), read('from=here'), 'slip')).toBe(false);
  });
  it('of one reason: that reason only, and never a lost game that is not analysed', () => {
    expect(matches(game({}), read('result=loss&why=slip'), 'slip')).toBe(true);
    expect(matches(game({}), read('result=loss&why=slip'), 'time')).toBe(false);
    expect(matches(game({}), read('result=loss&why=slip'), undefined)).toBe(false);
  });
});
