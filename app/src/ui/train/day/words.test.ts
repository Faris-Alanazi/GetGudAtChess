import { describe, expect, it } from 'vitest';
import { emptyDay, planDay, withDone, withTime, type DayPart, type TrainDay } from '../../../trainer/day';
import { barOf, countWords, goWords, isDayLink, leftWords, nextWords, partLink, thenWords, weekday } from './words';

const MIN = 60_000;
const READY: Record<DayPart, boolean> = { coach: true, mix: true, openings: true, win: true, rush: true };
const day = (minutes: Partial<Record<DayPart, number>>, done: DayPart[] = []): TrainDay => {
  let d = emptyDay('2026-12-23');
  for (const [p, n] of Object.entries(minutes)) d = withTime(d, p as DayPart, n * MIN, 1);
  for (const p of done) d = withDone(d, p);
  return d;
};
const plan = (d: TrainDay) => planDay(d, READY);

describe('the gold button', () => {
  it('on the Train page: Start, then what it goes on with', () => {
    expect(goWords(plan(day({})), 0)).toBe('Start');
    expect(goWords(plan(day({ coach: 5 }, ['coach'])), 5 * MIN)).toBe('Go on: Mixed questions');
    expect(goWords(plan(day({ coach: 5, mix: 12 }, ['coach', 'mix'])), 17 * MIN)).toBe('Go on: Openings');
  });
  it('at the end of a part: the next one and how long it takes', () => {
    expect(nextWords(plan(day({ coach: 5, mix: 12 }, ['coach', 'mix'])))).toBe('Next: Openings, 5 minutes');
  });
  it('a part he left half-way goes on, with the minutes it still has', () => {
    expect(nextWords(plan(day({ coach: 5, mix: 4 }, ['coach'])), 'mix')).toBe('Go on: Mixed questions, 8 minutes');
    expect(nextWords(plan(day({ coach: 5, mix: 11.2 }, ['coach'])), 'mix')).toBe('Go on: Mixed questions, 1 minute');
  });
  it('minutes that are missing at the end', () => {
    const d = day({ coach: 4, mix: 12, openings: 5, win: 3, rush: 2 }, ['coach', 'mix', 'openings', 'win', 'rush']);
    expect(nextWords(plan(d), 'rush')).toBe('4 minutes left: Mixed questions');
    expect(goWords(plan(d), d.ms)).toBe('Go on: Mixed questions');
  });
  it('nothing left', () => {
    const d = day({ coach: 5, mix: 12, openings: 5, win: 5, rush: 3 }, ['coach', 'mix', 'openings', 'win', 'rush']);
    expect(nextWords(plan(d), 'rush')).toBeNull();
    expect(goWords(plan(d), d.ms)).toBeNull();
  });
});

it('what a part still has, while it runs', () => {
  expect([12, 1, 0].map(leftWords)).toEqual(['12 min left', '1 min left', 'Time is up']);
});

describe('the line beside the gold button', () => {
  it('says what comes next', () => {
    expect(thenWords(plan(day({})))).toBe('The coach goes through your last lost game with you.');
    expect(thenWords(plan(day({ coach: 5 }, ['coach'])))).toBe('Your mistakes, puzzles, safe or not and board vision, in turn.');
  });
  it('when the minutes are full and only the rush is left, that it is for fun; when minutes are missing, how many', () => {
    expect(thenWords(plan(day({ coach: 8, mix: 12, openings: 5, win: 7 }, ['coach', 'mix', 'openings', 'win'])))).toBe('Your 30 minutes are full. This one is for fun.');
    expect(thenWords(plan(day({ coach: 4, mix: 12, openings: 5, win: 3, rush: 2 }, ['coach', 'mix', 'openings', 'win', 'rush'])))).toBe('4 minutes are left.');
  });
  it('nothing left: done for today', () => {
    expect(thenWords(plan(day({ mix: 30 }, ['coach', 'mix', 'openings', 'win', 'rush'])))).toBe('Done for today.');
  });
});

describe('how much of it is done', () => {
  it('counts in whole minutes', () => {
    expect(countWords(0)).toBe('0 of 30 minutes');
    expect(countWords(11.8 * MIN)).toBe('12 of 30 minutes');
    expect(countWords(29.6 * MIN)).toBe('30 of 30 minutes');
    expect(countWords(34.2 * MIN)).toBe('34 minutes');
  });
  it('the bar: every part with its name and minutes, what is done and what is next', () => {
    const d = day({ coach: 6, mix: 4 }, ['coach']);
    expect(barOf(plan(d)).map((b) => [b.name, b.minutes, b.state, b.part])).toEqual([
      ['With the coach', 6, 'done', null], ['Mixed questions', 11, 'next', 'mix'], ['Openings', 5, 'later', 'openings'], ['Win it', 5, 'later', 'win'], ['Puzzle rush', 3, 'later', 'rush'],
    ]);
    expect(barOf(plan(d))[1].share).toBeCloseTo(4 / 11);
    expect(barOf(plan(withTime(day({}), 'single', 6 * MIN, 1)))[0]).toMatchObject({ name: 'Your own choice', state: 'done', part: null });
  });
});

it('the letter over a day', () => {
  expect(['2026-12-21', '2026-12-22', '2026-12-27'].map(weekday)).toEqual(['M', 'T', 'S']);
});

describe('the addresses of the parts', () => {
  it('say that they belong to the day', () => {
    expect(partLink('coach', 'a/b')).toBe('/games/a%2Fb?coach=lesson&day=1');
    expect(partLink('mix')).toBe('/train/puzzles?mode=today&start=1&day=1');
    expect(partLink('openings')).toBe('/train/openings?day=1');
    expect(partLink('win')).toBe('/train/win?day=1');
    expect(partLink('rush')).toBe('/train/puzzles?mode=rush&clock=clock3&start=1&day=1');
    for (const p of ['coach', 'mix', 'openings', 'win', 'rush'] as const) expect(isDayLink(partLink(p, 'g').split('?')[1])).toBe(true);
    expect(isDayLink('?mode=rush')).toBe(false);
    // the mixed questions are nothing but a part of the day, wherever the link to them stands
    expect(isDayLink('?mode=today&start=1')).toBe(true);
  });
});
