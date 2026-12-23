// How a rating really moves. The heart of it: a player who stays equally strong must hardly ever get a "clear" pace.
import { describe, expect, it } from 'vitest';
import { FORECAST } from '../contracts/config';
import type { RatingPoint } from '../contracts/types';
import { randomFrom } from './chance';
import { ahead, forecast } from './index';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();

/**
 * The rating of a made-up player: `n` games over eight weeks, each worth up to 16 points as in the rating rules, against
 * players rated like them. Their real strength rises by `gain` points a month (0 = it stays the same), and 60 games were
 * played before, so the rating has already found its level.
 */
function player(rnd: () => number, n: number, gain = 0): RatingPoint[] {
  const times = Array.from({ length: n }, () => NOW - rnd() * FORECAST.windowDays * DAY).sort((a, b) => a - b);
  let rating = 1000;
  const play = (strength: number) => {
    const wins = rnd() < 1 / (1 + 10 ** ((rating - strength) / 400));
    rating += wins ? 8 : -8;
  };
  for (let i = 0; i < 60; i++) play(1000);
  return times.map((t) => {
    play(1000 + (gain * (t - (NOW - FORECAST.windowDays * DAY))) / (30 * DAY));
    return { t, rating };
  });
}
const goal = { rating: 1500, date: NOW + 300 * DAY };
const share = (n: number, gain: number, seed: number, players = 600) => {
  const rnd = randomFrom(seed);
  let clear = 0;
  for (let i = 0; i < players; i++) if (forecast(player(rnd, n, gain), goal, NOW).clear) clear++;
  return clear / players;
};

describe('forecast: the pace is only "clear" when it is more than luck', () => {
  it('a player who stays equally strong gets a clear pace at most about 1 time in 20', () => {
    for (const n of [30, 65, 133]) expect(share(n, 0, 1), `${n} games`).toBeLessThanOrEqual(0.06);
  });
  it('a player who gets 200 points a month better gets one most of the time', () => {
    // the price of being careful: 100 points a month is noticed only about 1 time in 5
    expect(share(133, 200, 2)).toBeGreaterThan(0.8);
  });
  it('says nothing from too few games, however steep they look', () => {
    const few = Array.from({ length: FORECAST.minGames - 1 }, (_, i) => ({ t: NOW - (FORECAST.minGames - i) * DAY, rating: 1000 + i * 8 }));
    const f = forecast(few, goal, NOW);
    expect(f).toMatchObject({ games: FORECAST.minGames - 1, enough: false, clear: false, arrival: null, verdict: 'unknown' });
  });
  it('counts only the games of the last weeks', () => {
    const old = Array.from({ length: 80 }, (_, i) => ({ t: NOW - (60 + i) * DAY, rating: 1000 }));
    expect(forecast(old, goal, NOW)).toMatchObject({ games: 0, current: 1000, verdict: 'unknown' });
  });
});

describe('forecast: "at this pace you get there in"', () => {
  /** One game a day on a straight line of `perMonth` points a month, with a wobble of `wobble` points up and down. */
  const line = (perMonth: number, wobble = 0) => Array.from({ length: 57 }, (_, i) => ({
    t: NOW - (56 - i) * DAY, rating: 1000 + (perMonth * (i - 56)) / 30 + (i % 2 ? wobble : -wobble) * (i === 56 ? 0 : 1),
  }));
  it('reads +100 a month from a perfect line, and the day it arrives', () => {
    const f = forecast(line(100), goal, NOW);
    expect(f.current).toBeCloseTo(1000, 6);
    expect(f.perMonth).toBeCloseTo(100, 6);
    expect(f.give).toBeCloseTo(0, 6);
    expect(f.neededPerMonth).toBeCloseTo(50, 6);
    expect(f.verdict).toBe('fast_enough');
    expect((f.arrival!.at - NOW) / DAY).toBeCloseTo(150, 4);
  });
  it('gives a span around it when the games wobble: sooner at best, later at worst', () => {
    const f = forecast(line(100, 3), goal, NOW);
    expect(f.arrival!.soonest).toBeLessThan(f.arrival!.at);
    expect(f.arrival!.latest === null || f.arrival!.latest > f.arrival!.at).toBe(true);
  });
  it('is silent when the rating falls, stands still or would take years', () => {
    expect(forecast(line(-40), goal, NOW).arrival).toBeNull();
    expect(forecast(line(0, 6), goal, NOW).arrival).toBeNull();
    const slow = forecast(line(10), goal, NOW);
    expect(slow.clear).toBe(true);
    expect(slow.arrival).toBeNull();   // 50 months
  });
  it('says whether going on like now is enough for the goal, and "open" when it can go either way', () => {
    expect(forecast(line(100), { ...goal, rating: 2500 }, NOW).verdict).toBe('too_slow'); // needs 150
    expect(forecast(line(60, 8), { ...goal, rating: 1300 }, NOW).verdict).toBe('open'); // needs 30
    expect(forecast(line(100), { ...goal, rating: 1000 }, NOW)).toMatchObject({ verdict: 'there', neededPerMonth: 0, arrival: null });
  });
  it('the word fits the picture: where the forecast stands on the day of the goal', () => {
    for (const [perMonth, wobble] of [[100, 0], [60, 6], [20, 8], [-30, 8]]) {
      for (const rating of [1050, 1300, 1700, 2400]) {
        const f = forecast(line(perMonth, wobble), { ...goal, rating }, NOW);
        const end = ahead(f, (goal.date - NOW) / DAY);
        expect(f.verdict).toBe(end.mid >= rating ? 'fast_enough' : end.high < rating ? 'too_slow' : 'open');
      }
    }
  });
  it('says nothing about a goal whose date is over', () => {
    const f = forecast(line(100), { rating: 1500, date: NOW - DAY }, NOW);
    expect(f).toMatchObject({ verdict: 'unknown', neededPerMonth: 0 });
  });
});
