// The rating goals, one for each mode: nothing is built in. A goal starts from the player's own rating, on the day they set it.
import { describe, expect, it } from 'vitest';
import type { GameRecord, ModeGoal } from '../contracts/types';
import {
  checkpoints, currentRating, goalsOf, hasGoal, isGoal, nextStop, startGoal, suggestGoal, targetAt, withGoal, withStart,
} from './index';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime(); // 10 March 2027, local noon

function game(id: string, o: Partial<GameRecord> = {}): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt: NOW - DAY, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
    result: 'win', termination: 'resignation', plyCount: 20, ...o,
  };
}
const goal = (o: Partial<ModeGoal> = {}): ModeGoal => ({ rating: 1200, start: NOW, date: NOW + 90 * DAY, from: 700, ...o });

describe('isGoal and hasGoal', () => {
  it('need a rating and an end date after the start', () => {
    expect(isGoal(undefined)).toBe(false);
    expect(isGoal(goal({ date: NOW }))).toBe(false);
    expect(isGoal(goal({ rating: 0 }))).toBe(false);
    expect(isGoal(goal())).toBe(true);
  });
  it('one mode with a goal is enough', () => {
    expect(hasGoal({})).toBe(false);
    expect(hasGoal({ goals: {} })).toBe(false);
    expect(hasGoal({ goals: { bullet: goal() } })).toBe(true);
  });
});

describe('goalsOf: the one old goal becomes a goal for blitz and one for rapid', () => {
  const old = { goalRating: 1500, goalStart: NOW, goalDate: NOW + 300 * DAY, startRatings: { blitz: 610, rapid: 912 } };
  it('with the same rating and dates, and each mode\'s own starting rating', () => {
    expect(goalsOf(old)).toEqual({
      blitz: { rating: 1500, start: NOW, date: NOW + 300 * DAY, from: 610 },
      rapid: { rating: 1500, start: NOW, date: NOW + 300 * DAY, from: 912 },
    });
  });
  it('an even older goal without starting ratings moves too', () => {
    expect(goalsOf({ ...old, startRatings: undefined }).blitz).toEqual({ rating: 1500, start: NOW, date: NOW + 300 * DAY, from: 0 });
  });
  it('no old goal, no goals', () => {
    expect(goalsOf({})).toEqual({});
    expect(goalsOf({ goalRating: 0, goalStart: 0, goalDate: 0, startRatings: { blitz: 0, rapid: 0 } })).toEqual({});
  });
  it('goals that are saved always win: a goal removed later does not come back from the old fields', () => {
    expect(goalsOf({ ...old, goals: {} })).toEqual({});
    const own = { bullet: goal() };
    expect(goalsOf({ ...old, goals: own })).toBe(own);
  });
});

describe('withGoal', () => {
  it('sets, changes and removes one mode and leaves the others and the old object alone', () => {
    const before = { blitz: goal() };
    const two = withGoal(before, 'rapid', goal({ rating: 1400 }));
    expect(two).toEqual({ blitz: goal(), rapid: goal({ rating: 1400 }) });
    expect(withGoal(two, 'blitz', null)).toEqual({ rapid: goal({ rating: 1400 }) });
    expect(before).toEqual({ blitz: goal() });
  });
});

describe('currentRating', () => {
  it('is the latest rated chess.com rating in that mode, and 0 where there is none', () => {
    const games = [
      game('old', { playedAt: NOW - 9 * DAY, playerRating: 600 }),
      game('new', { playedAt: NOW - 2 * DAY, playerRating: 655 }),
      game('unrated', { playedAt: NOW - DAY, playerRating: 900, rated: false }),
      game('against the app', { playedAt: NOW - DAY, playerRating: 1500, source: 'app' }),
      game('bullet', { playedAt: NOW - DAY, playerRating: 480, speed: 'bullet' }),
    ];
    expect(currentRating(games, 'blitz')).toBe(655);
    expect(currentRating(games, 'bullet')).toBe(480);
    expect(currentRating(games, 'rapid')).toBe(0);
  });
});

describe('suggestGoal', () => {
  it('offers about 150 points above the rating in that mode, rounded up to a hundred, one year ahead', () => {
    const games = [
      game('b1', { playerRating: 640, playedAt: NOW - 5 * DAY }),
      game('b2', { playerRating: 655, playedAt: NOW - 4 * DAY }),
      game('r1', { speed: 'rapid', playerRating: 1310, playedAt: NOW - 3 * DAY }),
    ];
    const date = new Date(2028, 2, 10, 12, 0).getTime();
    expect(suggestGoal(games, 'blitz', NOW)).toEqual({ rating: 900, date });
    expect(suggestGoal(games, 'rapid', NOW)).toEqual({ rating: 1500, date });
    expect(suggestGoal(games, 'bullet', NOW)).toBeNull();
  });
  it('rounds up from an exact hundred too (850 → 1000)', () => {
    expect(suggestGoal([game('r', { speed: 'rapid', playerRating: 850 })], 'rapid', NOW)?.rating).toBe(1000);
  });
  it('offers nothing without a rated game', () => {
    expect(suggestGoal([], 'blitz', NOW)).toBeNull();
    expect(suggestGoal([game('u', { rated: false, playerRating: 700 })], 'blitz', NOW)).toBeNull();
  });
});

describe('startGoal', () => {
  it('starts the plan today, from the rating the player has today in that mode', () => {
    const games = [game('b', { playerRating: 655 }), game('r', { speed: 'rapid', playerRating: 912 })];
    const date = NOW + 365 * DAY;
    expect(startGoal(games, 'rapid', { rating: 1200, date }, NOW)).toEqual({ rating: 1200, start: NOW, date, from: 912 });
    expect(startGoal(games, 'bullet', { rating: 700, date }, NOW).from).toBe(0);
  });
});

describe('checkpoints', () => {
  const start = new Date(2026, 10, 20).getTime();
  const base: ModeGoal = { rating: 1400, start, date: new Date(2027, 10, 20).getTime(), from: 400 };

  it('is a straight line from the player\'s own start to the goal, with a stop every three months', () => {
    const cps = checkpoints(base);
    expect(cps.map((c) => c.label)).toEqual(['Start', 'Month 3', 'Month 6', 'Month 9', 'Goal']);
    expect(cps[0]).toEqual({ label: 'Start', date: start, rating: 400 });
    expect(cps[4]).toEqual({ label: 'Goal', date: base.date, rating: 1400 });
    expect(cps[1].date).toBe(new Date(2027, 1, 20).getTime());
    const share = (cps[2].date - start) / (base.date - start);
    expect(cps[2].rating).toBe(Math.round(400 + share * 1000));
  });
  it('targetAt between two stops lies on the same straight line', () => {
    const cps = checkpoints(base);
    const mid = (cps[0].date + cps[1].date) / 2;
    expect(targetAt(mid, cps)).toBeCloseTo((cps[0].rating + cps[1].rating) / 2, 6);
    expect(targetAt(start - DAY, cps)).toBe(400);
    expect(targetAt(base.date + DAY, cps)).toBe(1400);
  });
  it('drops a stop that falls in the last weeks before the goal date', () => {
    // 13 months and 11 days: month 12 would be 41 days before the end
    const cps = checkpoints({ ...base, date: new Date(2027, 11, 31).getTime() });
    expect(cps.map((c) => c.label)).toEqual(['Start', 'Month 3', 'Month 6', 'Month 9', 'Goal']);
  });
  it('keeps the start and the goal for a short goal', () => {
    expect(checkpoints({ ...base, date: start + 30 * DAY }).map((c) => c.label)).toEqual(['Start', 'Goal']);
  });
  it('never slopes down: a rating already above the goal gets a flat plan at the goal', () => {
    expect(checkpoints({ ...base, from: 1600 }).every((c) => c.rating === 1400)).toBe(true);
  });
  it('is empty when no goal is set', () => {
    expect(checkpoints(undefined)).toEqual([]);
    expect(checkpoints({ ...base, date: start })).toEqual([]);
  });
});

describe('nextStop', () => {
  const start = new Date(2026, 10, 20).getTime();
  const cps = checkpoints({ rating: 1400, start, date: new Date(2027, 10, 20).getTime(), from: 400 });
  it('is the first stop still to come', () => {
    expect(nextStop(cps, 500, start + 10 * DAY)?.label).toBe('Month 3');
    expect(nextStop(cps, 500, start + 100 * DAY)?.label).toBe('Month 6');
  });
  it('leaves out a stop the rating has already reached', () => {
    expect(nextStop(cps, cps[1].rating, start + 10 * DAY)?.label).toBe('Month 6');
  });
  it('is nothing once the goal is reached or its date is over', () => {
    expect(nextStop(cps, 1400, start + 10 * DAY)).toBeNull();
    expect(nextStop(cps, 500, start + 400 * DAY)).toBeNull();
  });
});

describe('withStart', () => {
  const start = NOW - 30 * DAY;
  const g = goal({ start, date: NOW + 300 * DAY, from: 0 });
  it('fills a missing starting rating with the rating the player had when the goal began', () => {
    const games = [
      game('before', { playerRating: 610, playedAt: start - 3 * DAY }),
      game('after', { playerRating: 700, playedAt: start + 3 * DAY }),
    ];
    expect(withStart(g, games, 'blitz').from).toBe(610);
  });
  it('uses the first rated game after the start when there was none before it', () => {
    expect(withStart(g, [game('after', { playerRating: 700, playedAt: start + 3 * DAY })], 'blitz').from).toBe(700);
  });
  it('leaves a saved starting rating alone, and 0 where the player has no rated game', () => {
    const rapid = [game('r', { speed: 'rapid', playerRating: 1000 })];
    expect(withStart({ ...g, from: 912 }, rapid, 'rapid').from).toBe(912);
    expect(withStart(g, rapid, 'blitz').from).toBe(0);
  });
});
