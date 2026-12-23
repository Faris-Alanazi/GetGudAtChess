// The chart of "Where am I going?" in pixels: what is in the picture, how high the goal stands, and that no two names lie
// on each other.
import { describe, expect, it } from 'vitest';
import type { GameRecord, Goals } from '../../contracts/types';
import { addMonths, ahead, likelyAt, roadFor } from '../../eval';
import { apart, hasGoalView, nextSpot, playDays, roadPicture, spotAt, WIDE } from './roadPicture';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();
const W = 934, H = 300;

/** `n` rated rapid games, two a day up to today, the last one at 1000, climbing `perMonth` a month and jumping by `wobble`. */
function games(n: number, perMonth = 0, wobble = 8, endBack = 0): GameRecord[] {
  return Array.from({ length: n }, (_, i) => {
    const back = endBack + (n - 1 - i) / 2;
    return {
      id: `g${i}`, source: 'chesscom', pgn: '', playedAt: NOW - back * DAY, timeControl: '600', baseSeconds: 600, incrementSeconds: 0,
      speed: 'rapid', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them', result: 'win', termination: 'resignation', plyCount: 30,
      playerRating: Math.round(1000 - (perMonth * back) / 30 + (i === n - 1 ? 0 : i % 2 ? wobble : -wobble)),
    } as GameRecord;
  });
}
const goal = (rating: number, days: number): Goals => ({ rapid: { rating, start: NOW - 30 * DAY, date: NOW + days * DAY, from: 990 } });
const road = (g: GameRecord[], goals: Goals = {}) => roadFor(g, goals, 'rapid', NOW);

describe('playDays', () => {
  it('has one entry a day: the rating after the last game of it', () => {
    const at = (h: number, rating: number) => ({ t: new Date(2027, 2, 8, h).getTime(), rating });
    expect(playDays([at(9, 1000), at(12, 1010), at(20, 1004), { t: new Date(2027, 2, 9, 1).getTime(), rating: 990 }])).toEqual([
      { t: at(20, 0).t, rating: 1004, games: 3 },
      { t: new Date(2027, 2, 9, 1).getTime(), rating: 990, games: 1 },
    ]);
  });
});

describe('roadPicture', () => {
  it('shows three months back and three ahead, with today in the middle', () => {
    const p = roadPicture(road(games(80)), 'near', W, H);
    expect(p.from).toBe(addMonths(NOW, -3));
    expect(p.to).toBe(addMonths(NOW, 3));
    expect(Math.abs(p.today - (p.left + p.right) / 2)).toBeLessThan(12);
    expect(p.forecast).not.toBeNull();
  });
  it('keeps the whole likely range, his rating and what the goal needs inside the picture', () => {
    for (const goals of [{}, goal(1050, 300), goal(1400, 300), goal(2400, 200), goal(1100, 40), goal(700, 100)]) {
      for (const view of ['near', 'goal'] as const) {
        const r = road(games(80, 30), goals);
        const p = roadPicture(r, view, W, H);
        const a = ahead(r.fc, (p.to - NOW) / DAY);
        for (const v of [a.low, a.high, a.mid, 1000, ...p.days.map((d) => d.rating)]) {
          expect(p.y(v)).toBeGreaterThanOrEqual(p.top - 1);
          expect(p.y(v)).toBeLessThanOrEqual(p.bottom + 1);
        }
        for (const [, px, py] of (p.need ?? '').matchAll(/([\d.]+),([\d.]+)/g)) {
          expect(Number(px)).toBeLessThanOrEqual(p.right + 1);
          expect(Number(py)).toBeGreaterThanOrEqual(p.top - 1);
        }
      }
    }
  });
  it('draws the goal at its height when it is near, and at the top edge when it is far above', () => {
    const near = roadPicture(road(games(80), goal(1080, 300)), 'near', W, H);
    expect(near.goal).toMatchObject({ beyond: false });
    expect(near.goal!.y).toBeCloseTo(near.y(1080), 6);
    const far = roadPicture(road(games(80), goal(2400, 300)), 'near', W, H);
    expect(far.goal).toMatchObject({ beyond: true, y: far.top });
    expect(far.names.find((n) => n.id === 'goal')?.lines).toEqual(['Goal 2400 ↑', 'higher than this picture']);
  });
  it('until the goal: ends on the day of the goal, at its height, with its flag there', () => {
    const r = road(games(80), goal(2400, 300));
    expect(hasGoalView(r)).toBe(true);
    const p = roadPicture(r, 'goal', W, H);
    expect(p.to).toBe(NOW + 300 * DAY);
    expect(p.goal).toMatchObject({ beyond: false, flag: p.right });
    expect(p.names.find((n) => n.id === 'need')!.x).toBeLessThan(p.right);
  });
  it('a goal within three months needs no second view: its flag is in the first one', () => {
    const r = road(games(80), goal(1060, 40));
    expect(hasGoalView(r)).toBe(false);
    const p = roadPicture(r, 'goal', W, H);
    expect(p.to).toBe(addMonths(NOW, 3));
    expect(p.goal!.flag).toBeCloseTo(p.x(NOW + 40 * DAY), 6);
  });
  it('has nothing to need when the goal is reached or its date is over', () => {
    expect(roadPicture(road(games(80), goal(900, 100)), 'near', W, H).need).toBeNull();
    expect(roadPicture(road(games(80), { rapid: { rating: 1400, start: NOW - 60 * DAY, date: NOW - DAY, from: 900 } }), 'near', W, H).need).toBeNull();
  });
  it('without enough games there is no forecast, but his rating and the goal are there', () => {
    const p = roadPicture(road(games(12), goal(1100, 200)), 'near', W, H);
    expect(p.forecast).toBeNull();
    expect(p.rating).not.toBe('');
    expect(p.need).not.toBeNull();
    expect(p.names.map((n) => n.id)).not.toContain('forecast');
  });
  it('a mode never played, with a goal: a picture without a rating', () => {
    const p = roadPicture(road([], goal(1100, 200)), 'near', W, H);
    expect(p.rating).toBe('');
    expect(p.need).toBeNull();
    expect(p.goal).not.toBeNull();
    expect(p.names.map((n) => n.id)).toEqual(['goal']);
  });
  it('the line stays level through a break', () => {
    // 40 games long ago at the same height, a break of about 40 days, then one game higher
    const old = games(40, 0, 0, 40);
    const back = { ...games(1)[0], id: 'back', playerRating: 1100 };
    const p = roadPicture(road([...old, back]), 'near', W, H);
    const pts = [...p.rating.matchAll(/([\d.]+),([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const last = pts.length - 1;   // today; before it the day he came back, before that the day before
    expect(pts[last - 2][1]).toBeCloseTo(p.y(1000), 0);
    expect(p.today - pts[last - 2][0]).toBeLessThan(8);
  });
  it('no two names lie on each other, in any mix of goal and pace', () => {
    for (const perMonth of [-60, 0, 60]) {
      for (const [rating, days] of [[1010, 300], [1030, 95], [1100, 200], [1500, 300], [3000, 300], [900, 200], [1020, 20]]) {
        for (const view of ['near', 'goal'] as const) {
          const p = roadPicture(road(games(80, perMonth, 6), goal(rating, days)), view, W, H);
          const side = p.names.filter((n) => n.x > p.right).map((n) => ({ from: n.y - n.lines.length * 7.5, to: n.y + n.lines.length * 7.5 })).sort((a, b) => a.from - b.from);
          for (let i = 1; i < side.length; i++) expect(side[i].from).toBeGreaterThan(side[i - 1].to);
          for (const s of side) {
            expect(s.from).toBeGreaterThan(0);
            expect(s.to).toBeLessThan(H);
          }
        }
      }
    }
  });
  it('"Your rating" stands at the line, also when the line is only a few days old', () => {
    for (const n of [80, 45, 20, 6, 2]) {
      const p = roadPicture(road(games(n)), 'near', W, H);
      const start = p.x(p.days[0].t), name = p.names.find((x) => x.id === 'rating')!;
      const from = name.anchor === 'end' ? name.x - 74 : name.x, to = from + 74;
      // it begins on the line, or ends right before it
      expect(from >= start - 1 || start - to < 16, `${n} games: ${from} to ${to}, the line from ${start}`).toBe(true);
      expect(to).toBeLessThan(p.today);
      if (to < start) expect(Math.abs(name.y - p.y(p.days[0].rating))).toBeLessThan(12);
    }
  });
  it('on a narrow screen the names stand above the chart, not in it', () => {
    const p = roadPicture(road(games(80), goal(1400, 300)), 'near', WIDE - 1, H);
    expect(p.names).toEqual([]);
    expect(p.right).toBe(WIDE - 11);
  });
  it('the scale has a few round numbers, and the months have room', () => {
    for (const [rating, days, view] of [[1100, 300, 'near'], [2400, 700, 'goal'], [1400, 1500, 'goal']] as const) {
      const p = roadPicture(road(games(80), goal(rating, days)), view, W, H);
      expect(p.grid.length).toBeGreaterThanOrEqual(2);
      expect(p.grid.length).toBeLessThanOrEqual(7);
      for (const g of p.grid) expect(g.rating % 10).toBe(0);
      expect(p.months.length).toBeGreaterThanOrEqual(1);
      for (let i = 1; i < p.months.length; i++) expect(p.months[i].x - p.months[i - 1].x).toBeGreaterThan(45);
    }
  });
});

describe('apart', () => {
  it('leaves names alone that have room', () => {
    expect(apart([{ y: 40, h: 15 }, { y: 100, h: 30 }], 0, 200)).toEqual([40, 100]);
  });
  it('moves names apart that lie on each other, and keeps them inside', () => {
    const ys = apart([{ y: 195, h: 30 }, { y: 196, h: 15 }, { y: 10, h: 15 }], 0, 200);
    expect(ys[2]).toBe(10);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(15 / 2 + 30 / 2 + 6 - 1e-9);
    expect(ys[1] + 7.5).toBeLessThanOrEqual(200);
  });
});

describe('spotAt and nextSpot: any day in numbers', () => {
  const r = road(games(80, 30), goal(1400, 300));
  const p = roadPicture(r, 'near', W, H);
  it('before today: the nearest day he played', () => {
    const s = spotAt(r, p, p.x(NOW - 10 * DAY))!;
    expect(s.past).not.toBeNull();
    expect(Math.abs(s.t - (NOW - 10 * DAY))).toBeLessThan(DAY);
    expect(s.likely).toBeNull();
  });
  it('after today: the forecast, the range and what the goal needs, the same numbers as the sentences', () => {
    const s = spotAt(r, p, p.right)!;
    expect(s.past).toBeNull();
    expect(s.likely).toEqual(likelyAt(r, s.t));
    expect(s.need).toBeGreaterThan(1000);
  });
  it('the arrow keys go from day to day, and stop at the ends', () => {
    let s = nextSpot(r, p, null, 1);
    expect(s!.t).toBeGreaterThan(NOW);
    for (let i = 0; i < 40; i++) s = nextSpot(r, p, s, 1);
    expect(Math.abs(s!.t - p.to)).toBeLessThan(2 * DAY);
    s = nextSpot(r, p, null, -1);
    expect(s!.past).not.toBeNull();
    for (let i = 0; i < 200; i++) s = nextSpot(r, p, s, -1);
    expect(s!.t).toBe(p.days[0].t);
  });
});
