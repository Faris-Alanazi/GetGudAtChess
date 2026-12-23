import { describe, expect, it } from 'vitest';
import { blackShare, buildSkill, CAP_X, emptySkill, sideLevel, squareNeed, weakness, withAnswer } from './skill';
import { dailyTotals, pieceTotals } from './stats';
import { answerMs, liveStats, MAX_MS, outcomeOf } from './timing';
import type { NotationAnswer } from './types';

const sq = (target: string, ms: number, ok = true, extra: Partial<NotationAnswer> = {}): NotationAnswer =>
  ({ mode: 'square', target, side: 'white', ms, ok, at: 0, ...extra });

describe('answers: right, misses and time-outs apart', () => {
  it('the three outcomes', () => {
    expect(outcomeOf(sq('e4', 900))).toBe('right');
    expect(outcomeOf(sq('e4', 900, false, { picked: 'e5' }))).toBe('miss');
    expect(outcomeOf(sq('e4', MAX_MS, false, { timeout: true }))).toBe('timeout');
    // saved before time-outs existed: cut at one minute, and counted right; it is a time-out now
    expect(outcomeOf(sq('e4', MAX_MS, true))).toBe('timeout');
  });

  it('per square: misses, delays and time-outs are counted apart, and a long answer is capped', () => {
    const s = buildSkill([
      sq('e4', 1000), sq('d4', 1000), sq('c4', 1000), // his target: 1 s
      sq('e4', 9000), // a delay: a slow right answer, counted as at most 3 times his target
      sq('e4', 1500, false, { picked: 'e5' }), // a miss
      sq('e4', MAX_MS, false, { timeout: true }), // a time-out
      sq('e4', MAX_MS, true), // an old answer cut at one minute: a time-out too
    ], 'white');
    const e4 = s.squares.e4;
    expect(e4).toMatchObject({ n: 3, misses: 1, timeouts: 2 });
    // 1 s, then 9 s capped at 3 s: 1000 + 0.3 x (3000 - 1000)
    expect(e4.avgMs).toBe(1000 + 0.3 * (CAP_X * 1000 - 1000));
    expect(s).toMatchObject({ n: 5, misses: 1, timeouts: 2, targetMs: 1000 });
    // a miss and a time-out never change the time
    expect(buildSkill([sq('e4', 1000), sq('e4', 400, false)], 'white').squares.e4.avgMs).toBe(1000);
  });

  it('the other side and Play the move are not counted', () => {
    const s = buildSkill([sq('e4', 1000, true, { side: 'black' }), { ...sq('e4', 1000), mode: 'move', target: 'e4' }], 'white');
    expect(s.n).toBe(0);
    expect(s.squares.e4.lastSeq).toBe(-1);
  });

  it('a prompt left alone is cut at one minute', () => {
    expect(answerMs(0, 10 * 60_000)).toBe(MAX_MS);
  });

  it('live: misses and time-outs apart; a time-out is not in the average and ends the run of right answers', () => {
    const s = liveStats([sq('e4', 1000), sq('e5', 3000), sq('e6', 500, false), sq('e7', MAX_MS, false, { timeout: true })]);
    expect(s).toMatchObject({ avgMs: 2000, misses: 1, timeouts: 1, streak: 0, n: 4 });
  });

  it('per day and per piece: misses and time-outs apart from the times', () => {
    const day = new Date(2026, 11, 20, 10).getTime();
    const list: NotationAnswer[] = [
      sq('e4', 1000, true, { at: day }), sq('e4', 2000, false, { at: day }), sq('e4', MAX_MS, false, { at: day, timeout: true }),
      sq('e4', 3000, true, { at: day, side: 'black' }),
    ];
    expect(dailyTotals(list, 'square', 'white')).toEqual([{ day: '2026-12-20', avgMs: 1000, n: 2, misses: 1, timeouts: 1, missRate: 0.5 }]);
    expect(dailyTotals(list, 'square')[0].avgMs).toBe(2000);
    const mv = (piece: 'queen' | 'pawn', ms: number, ok = true): NotationAnswer => ({ mode: 'move', target: 'x', side: 'white', ms, ok, at: day, piece });
    const pieces = pieceTotals([mv('pawn', 800), mv('pawn', 9000, false), mv('queen', 2000), mv('queen', MAX_MS)]);
    expect(pieces.map((p) => p.piece)).toEqual(['queen', 'pawn']);
    expect(pieces[1]).toMatchObject({ avgMs: 800, n: 2, misses: 1, timeouts: 0 });
    expect(pieces[0]).toMatchObject({ avgMs: 2000, n: 1, misses: 0, timeouts: 1 });
  });
});

describe('how much a square needs practice', () => {
  const base = Array.from({ length: 64 }, (_, i) => sq(`${'abcdefgh'[i >> 3]}${(i & 7) + 1}`, 1000));

  it('a square at twice his target has a speed gap of 1; at target 0', () => {
    let s = buildSkill(base, 'white');
    for (let i = 0; i < 12; i++) s = withAnswer(s, sq('e4', 2000));
    expect(s.targetMs).toBe(1000);
    expect(squareNeed(s, 'e4').speed).toBeCloseTo(1, 1);
    expect(squareNeed(s, 'd4').speed).toBe(0);
    expect(squareNeed(s, 'e4').weight).toBeGreaterThan(2 * squareNeed(s, 'd4').weight);
  });

  it('a fresh miss weighs about as much as being twice as slow, and fades as he gets it right again', () => {
    let s = buildSkill(base, 'white');
    s = withAnswer(s, sq('e4', 1000, false, { picked: 'e5' }));
    const fresh = squareNeed(s, 'e4').miss;
    expect(fresh).toBeGreaterThan(3);
    let rights = 0;
    while (squareNeed(s, 'e4').miss >= 1) {
      s = withAnswer(s, sq('e4', 1000));
      rights++;
    }
    expect(rights).toBe(5);
    expect(weakness(s, 'e4')).toBeLessThan(1);
  });

  it('a square never asked is unknown and long unseen; a square asked long ago comes back', () => {
    const s = emptySkill('white');
    expect(squareNeed(s, 'a1')).toMatchObject({ unknown: 1, stale: 3, speed: 0, miss: 0 });
    let t = buildSkill(base, 'white');
    expect(squareNeed(t, 'a1').stale).toBe(0);
    for (let i = 0; i < 200; i++) t = withAnswer(t, sq(i % 2 ? 'e4' : 'd5', 1000));
    expect(squareNeed(t, 'a1').stale).toBeGreaterThan(2);
  });

  it('one answer at a time gives the same skill as all at once', () => {
    const list = [...base, sq('e4', 3000), sq('e4', 800, false, { picked: 'f4' }), sq('h8', MAX_MS, false, { timeout: true })];
    let s = emptySkill('white');
    for (const a of list) s = withAnswer(s, a);
    expect(s).toEqual(buildSkill(list, 'white'));
  });

  it('the weaker side gets the bigger share in Both, never more than 75%', () => {
    const white = buildSkill(base, 'white');
    const black = buildSkill(base.map((a) => ({ ...a, side: 'black' as const, ms: 1500 })), 'black');
    expect(sideLevel(black)! / sideLevel(white)!).toBeCloseTo(1.5, 1);
    expect(blackShare(sideLevel(white), sideLevel(black))).toBeCloseTo(0.69, 2);
    expect(blackShare(1000, 5000)).toBe(0.75);
    expect(blackShare(null, 5000)).toBe(0.5);
  });
});
