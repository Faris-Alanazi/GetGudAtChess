// Where a rating is likely to be later. The heart of it: "likely" must mean about 8 times in 10, three months ahead too.
import { describe, expect, it } from 'vitest';
import { FORECAST } from '../contracts/config';
import type { RatingPoint } from '../contracts/types';
import { randomFrom } from './chance';
import { ahead, outlook } from './outlook';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();
const BACK = 120, AHEAD = 91;

const spread = (rnd: () => number) => { let s = 0; for (let i = 0; i < 12; i++) s += rnd(); return s - 6; };

/**
 * A made-up player for four months back and three months ahead, `perWeek` games a week by the rating rules (8 points for
 * an even game, against players rated like them). Their real strength gains `gain` points a month.
 */
function player(rnd: () => number, perWeek: number, gain: number): RatingPoint[] {
  const n = Math.round((perWeek * (BACK + AHEAD)) / 7);
  const times = Array.from({ length: n }, () => NOW + (rnd() * (BACK + AHEAD) - BACK) * DAY).sort((a, b) => a - b);
  let rating = 1000 + (gain * -BACK) / 30;
  return times.map((t) => {
    const strength = 1000 + (gain * (t - NOW)) / (30 * DAY);
    rating += rnd() < 1 / (1 + 10 ** ((rating - strength) / 400)) ? 8 : -8;
    return { t, rating };
  });
}

/** Of many such players: how often the later rating fell into the likely range, `days` ahead. */
function inside(perWeek: number, gainSpread: number, days: number, players = 500): number {
  const rnd = randomFrom(11);
  let hit = 0, all = 0;
  for (let i = 0; i < players; i++) {
    const games = player(rnd, perWeek, spread(rnd) * gainSpread);
    const o = outlook(games.filter((p) => p.t <= NOW), NOW);
    if (!o.enough) continue;
    all++;
    const later = games.filter((p) => p.t <= NOW + days * DAY).at(-1)!.rating;
    const a = ahead(o, days);
    if (later >= a.low && later <= a.high) hit++;
  }
  return hit / all;
}

/** `n` games over the last eight weeks on a line of `perMonth` points a month, wobbling up and down by `wobble`. */
const line = (n: number, perMonth: number, wobble = 0): RatingPoint[] => Array.from({ length: n }, (_, i) => {
  const back = ((n - 1 - i) / (n - 1)) * (FORECAST.windowDays - 1);
  return { t: NOW - back * DAY, rating: 1000 - (perMonth * back) / 30 + (i % 2 ? wobble : -wobble) * (i === n - 1 ? 0 : 1) };
});

describe('ahead: "likely" means about 8 times in 10', () => {
  it('for players who really get better or worse, a month and three months ahead', () => {
    for (const perWeek of [6, 14, 28]) {
      for (const days of [28, 91]) {
        const share = inside(perWeek, 30, days);
        expect(share, `${perWeek} games a week, ${days} days ahead`).toBeGreaterThanOrEqual(0.72);
        expect(share, `${perWeek} games a week, ${days} days ahead`).toBeLessThanOrEqual(0.9);
      }
    }
  });
  it('for players who stay equally strong it is right even more often, never less', () => {
    for (const days of [28, 56, 91]) expect(inside(14, 0, days), `${days} days ahead`).toBeGreaterThanOrEqual(0.78);
  });
});

describe('ahead: the line and the shaded area', () => {
  const o = outlook(line(80, 60, 6), NOW);
  it('begins at the rating of today, with no width', () => {
    expect(ahead(o, 0)).toEqual({ mid: 1000, low: 1000, high: 1000 });
  });
  it('gets wider the further it looks, the same way up and down', () => {
    const widths = [7, 28, 91, 300].map((d) => { const a = ahead(o, d); expect(a.high - a.mid).toBeCloseTo(a.mid - a.low, 6); return a.high - a.low; });
    expect([...widths].sort((a, b) => a - b)).toEqual(widths);
  });
  it('goes on at the pace: three times as far in three months as in one', () => {
    const one = ahead(o, 30).mid - 1000, three = ahead(o, 90).mid - 1000;
    expect(one).toBeGreaterThan(0);
    expect(three).toBeCloseTo(3 * one, 6);
  });
  it('never goes below the lowest rating there is', () => {
    const low = line(60, -200, 8).map((p) => ({ ...p, rating: p.rating - 800 }));
    expect(ahead(outlook(low, NOW), 300).low).toBe(100);
  });
});

describe('outlook: the pace counts only as far as the games prove it', () => {
  it('a perfectly steady climb counts in full', () => {
    expect(outlook(line(80, 100), NOW).perMonth).toBeCloseTo(100, 3);
  });
  it('one lucky evening counts only a little', () => {
    // seven quiet weeks, then 15 wins in a row on one evening
    const flat = Array.from({ length: 50 }, (_, i) => ({ t: NOW - (55 - i) * DAY, rating: 1000 + (i % 2 ? 8 : 0) }));
    const lucky = Array.from({ length: 15 }, (_, i) => ({ t: NOW - 1 * DAY + i * 600_000, rating: 1008 + 8 * (i + 1) }));
    const o = outlook([...flat, ...lucky], NOW);
    expect(o.current).toBe(1128);
    expect(o.perMonth).toBeGreaterThan(0);
    expect(o.perMonth).toBeLessThan(40);
  });
  it('the same climb counts more when the rating jumps about less', () => {
    expect(outlook(line(60, 60, 3), NOW).perMonth).toBeGreaterThan(outlook(line(60, 60, 12), NOW).perMonth);
  });
  it('too few games: no forecast', () => {
    const o = outlook(line(FORECAST.minGames - 1, 100, 8), NOW);
    expect(o).toMatchObject({ enough: false, games: FORECAST.minGames - 1, current: 1000 });
  });
  it('no games at all', () => {
    expect(outlook([], NOW)).toMatchObject({ enough: false, games: 0, current: 0, perMonth: 0 });
  });
});
