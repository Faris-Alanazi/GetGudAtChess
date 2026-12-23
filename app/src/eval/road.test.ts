// One mode's road to its goal, and the plain sentences about it.
import { describe, expect, it } from 'vitest';
import { FORECAST } from '../contracts/config';
import type { GameRecord, GoalSpeed, Goals } from '../contracts/types';
import { arrivalLine, goalLine, likelyAt, paceLine, roadFor, spanWords } from './road';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();
const YEAR = NOW + 365 * DAY;

/** `n` rated games in one mode, one every half day up to now, on a line of `perMonth` points a month, wobbling by `wobble`. */
function games(speed: GoalSpeed, n: number, perMonth: number, wobble = 0): GameRecord[] {
  return Array.from({ length: n }, (_, i) => {
    const back = (n - 1 - i) / 2;
    return {
      id: `${speed}${i}`, source: 'chesscom', pgn: '', playedAt: NOW - back * DAY, timeControl: '600', baseSeconds: 600, incrementSeconds: 0,
      speed, rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them', result: 'win', termination: 'resignation', plyCount: 30,
      playerRating: Math.round(1000 - (perMonth * back) / 30 + (i === n - 1 ? 0 : i % 2 ? wobble : -wobble)),
    } as GameRecord;
  });
}
const goals = (speed: GoalSpeed, rating: number, date = YEAR): Goals => ({ [speed]: { rating, start: NOW - 30 * DAY, date, from: 0 } });

describe('roadFor', () => {
  it('has today, the goal with its missing start filled in, and the next stop', () => {
    const r = roadFor(games('rapid', 70, 60), goals('rapid', 1400), 'rapid', NOW);
    expect(r.current).toBe(1000);
    expect(r.goal?.from).toBe(940);   // the rating on the day the goal began
    expect(r.next?.label).toBe('Month 3');
  });
  it('keeps each mode to its own games and its own goal', () => {
    const all = [...games('rapid', 60, 0), ...games('bullet', 6, 0)];
    const r = roadFor(all, goals('rapid', 1400), 'bullet', NOW);
    expect(r.goal).toBeNull();
    expect(r.fc.games).toBe(6);
    expect(r.points).toHaveLength(6);
  });
  it('a mode never played rated has no rating', () => {
    expect(roadFor([], {}, 'blitz', NOW).current).toBeNull();
  });
});

describe('paceLine: the pace, and how sure it is', () => {
  const line = (g: GameRecord[], speed: GoalSpeed = 'rapid') => paceLine(roadFor(g, goals(speed, 1500), speed, NOW));
  it('says so plainly when there are too few games', () => {
    expect(line([], 'bullet')).toBe('No rated bullet games yet.');
    expect(line(games('bullet', 6, 0), 'bullet')).toBe(`6 bullet games in the last 8 weeks. A forecast needs about ${FORECAST.minGames}.`);
    expect(line(games('bullet', 1, 0), 'bullet')).toBe(`1 bullet game in the last 8 weeks. A forecast needs about ${FORECAST.minGames}.`);
  });
  it('gives the pace, how far off it can be, and where it leads in three months', () => {
    expect(line(games('rapid', 60, 90))).toMatch(/^Your pace is about \+90 a month, give or take \d+\. Going on like that, you are at about 12\d\d in 3 months, likely between \d+ and \d+\.$/);
    expect(line(games('rapid', 60, -90))).toMatch(/^Your pace is about −90 a month, give or take \d+\. Going on like that, you are at about 7\d\d in 3 months/);
  });
  it('a rating that only jumps about has no pace to speak of', () => {
    expect(line(games('rapid', 60, 0, 8))).toMatch(/^Your pace is no real change, give or take \d+\. Going on like that, you are at about 1000 in 3 months/);
  });
  it('speaks about the player to the coach', () => {
    expect(paceLine(roadFor(games('rapid', 60, 90), {}, 'rapid', NOW), 'they')).toMatch(/^Their pace is .+ Going on like that, they are at about/);
  });
  it('says the same numbers as the picture', () => {
    const r = roadFor(games('rapid', 60, 40, 8), {}, 'rapid', NOW);
    const { about, low, high } = likelyAt(r, new Date(2027, 5, 10, 12, 0).getTime());
    expect(paceLine(r)).toContain(`about ${about} in 3 months, likely between ${low} and ${high}.`);
    expect(low).toBeLessThan(about);
    expect(high).toBeGreaterThan(about);
  });
});

describe('arrivalLine: "at this pace you get there", only when the numbers carry it', () => {
  const line = (g: GameRecord[], rating: number, date = YEAR) => arrivalLine(roadFor(g, goals('rapid', rating, date), 'rapid', NOW), NOW);
  it('gives the time and how far it could be off', () => {
    expect(line(games('rapid', 60, 90, 1), 1180)).toMatch(/^At this pace you get there in about 2 months( \(.+\))?\.$/);
  });
  it('says when it is years away', () => {
    expect(line(games('rapid', 60, 60), 2800)).toBe('At this pace it takes more than two years.');
  });
  it('is silent when the rating stands still, falls, or has too few games', () => {
    expect(line(games('rapid', 60, 0, 8), 1500)).toBeNull();
    expect(line(games('rapid', 60, -60), 1500)).toBeNull();
    expect(line(games('rapid', 10, 60), 1500)).toBeNull();
  });
  it('knows when the goal is reached and when its date is over', () => {
    expect(line(games('rapid', 60, 0), 1000)).toBe('You are there.');
    expect(line(games('rapid', 60, 0), 1500, NOW - DAY)).toBe('The date is over. Set a new one.');
  });
});

describe('goalLine: the few words under the goal', () => {
  const line = (g: GameRecord[], rating: number, date = YEAR) => goalLine(roadFor(g, goals('rapid', rating, date), 'rapid', NOW), NOW);
  it('says when he gets there, when his pace is enough', () => {
    expect(line(games('rapid', 60, 60, 1), 1090)).toMatch(/^At this pace in about \d (weeks|months)\.$/);
  });
  it('else what the goal asks, and never "0 a month" for a goal that is near', () => {
    expect(line(games('rapid', 60, 30), 2000)).toBe('It needs +80 a month.');
    expect(line(games('rapid', 60, 0), 1025)).toBe('It needs less than +5 a month.');
    expect(line(games('rapid', 10, 60), 1500)).toBe('It needs +40 a month.');
  });
  it('knows when the goal is reached and when its date is over', () => {
    expect(line(games('rapid', 60, 0), 1000)).toBe('');
    expect(line(games('rapid', 60, 0), 1500, NOW - DAY)).toBe('The date is over. Set a new one.');
  });
});

describe('spanWords', () => {
  it('uses weeks, months and years as a person would', () => {
    expect(spanWords(3 * DAY)).toBe('1 week');
    expect(spanWords(28 * DAY)).toBe('4 weeks');
    expect(spanWords(60 * DAY)).toBe('2 months');
    expect(spanWords(90 * DAY)).toBe('3 months');
    expect(spanWords(330 * DAY)).toBe('11 months');
    expect(spanWords(700 * DAY)).toBe('2 years');
  });
});
