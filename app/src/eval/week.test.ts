// One week of his games: how it went, what really changed, the best and the worst moment.
import { describe, expect, it } from 'vitest';
import type { ChanceEvent, GameAnalysis, GameRecord, LedgerEvent, MoveRecord, SpotId } from '../contracts/types';
import { EVENTS_VERSION } from '../core/events';
import { SPECIAL_VERSION } from '../core/special';
import { randomFrom } from './chance';
import { WEEK_MIN, weekReview, weekSpan } from './week';

const DAY = 86_400_000;
const NOW = new Date(2027, 0, 13, 18, 0).getTime();        // Wednesday
const FROM = new Date(2027, 0, 11).getTime(), TO = new Date(2027, 0, 18).getTime();

interface Say {
  at: number; speed?: 'blitz' | 'rapid'; result?: GameRecord['result']; rating?: number; base?: number;
  /** His costly moves: [move number, cost, kind]. */
  slips?: [number, number, SpotId?][];
  special?: [number, 'brilliant' | 'great', number?][];
  /** Wins he found; `free`: the ones that only took a queen that stood there. */
  found?: number[]; free?: number[];
  blunders?: number; analysed?: boolean; coached?: boolean;
}
const FORK = '6k1/3q1p1p/6p1/8/4N3/8/5PPP/6K1 w - - 0 1', FREE = '6k1/3q1p1p/6p1/4N3/8/8/5PPP/6K1 w - - 0 1';
let made = 0;
function game(o: Say): { g: GameRecord; a: GameAnalysis | null } {
  const id = `w${++made}`;
  const g = {
    id, source: 'chesscom', playedAt: o.at, speed: o.speed ?? 'rapid', baseSeconds: o.base ?? 600, incrementSeconds: 0, rated: true, playerColor: 'white',
    result: o.result ?? 'win', termination: 'checkmate', plyCount: 60, playerRating: o.rating ?? 1000, ...(o.coached ? { coached: true } : {}),
  } as unknown as GameRecord;
  const moves: MoveRecord[] = [];
  for (let n = 1; n <= 30; n++) {
    const slip = o.slips?.find((s) => s[0] === n);
    const sp = o.special?.find((s) => s[0] === n);
    const free = o.free?.includes(n);
    moves.push({
      ply: 2 * n - 1, moveNumber: n, color: 'white', isPlayer: true, san: `S${n}`, uci: free ? 'e5d7' : 'e4f6', fenBefore: free ? FREE : FORK, fenAfter: '', winBefore: 90, winAfter: 90 - (slip?.[1] ?? 0),
      loss: slip?.[1] ?? 0, accuracy: 80, phase: 'middlegame', clockState: 'normal', decided: false, secondWin: 60, label: n <= (o.blunders ?? 0) ? 'blunder' : 'best',
      ...(sp ? { special: sp[1], specialWhy: { altGap: sp[2] ?? 20 } } : {}),
    } as unknown as MoveRecord);
  }
  const ledger = (o.slips ?? []).map(([n, cost, spot]) => ({ id: `${id}:${2 * n - 1}`, gameId: id, ply: 2 * n - 1, playedAt: o.at, cost, cause: 'hung_piece', ...(spot ? { spot } : {}), tags: [], clockState: 'normal' }) as unknown as LedgerEvent);
  const chances = (o.found ?? []).map((n) => ({ id: `${id}:${n}`, gameId: id, ply: 2 * n - 1, kind: 'winning_shot', found: true, tags: [], clockState: 'normal' }) as unknown as ChanceEvent);
  const a = {
    id, gameId: id, eventsVersion: EVENTS_VERSION, specialVersion: SPECIAL_VERSION, moves, ledger, chances, threats: [],
    summary: {
      accuracy: 80, accuracyByPhase: {}, movesByPhase: {}, playerMoves: 30, developedBy10: 3, earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {},
      maxWin: 90, minWin: 40, reachedWinning: false, reachedLosing: false, mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: false, stalemateWhileWinning: false,
    },
  } as unknown as GameAnalysis;
  return { g, a: o.analysed === false ? null : a };
}
const review = (list: ReturnType<typeof game>[], from = FROM, to = TO) =>
  weekReview(list.map((x) => x.g), Object.fromEntries(list.flatMap((x) => (x.a ? [[x.g.id, x.a]] : []))), from, to);

describe('weekSpan', () => {
  it('is a week from Monday to Monday, this one or the one before', () => {
    expect(weekSpan(NOW, 0)).toEqual({ from: FROM, to: TO });
    expect(weekSpan(NOW, 1)).toEqual({ from: new Date(2027, 0, 4).getTime(), to: FROM });
  });
});

describe('weekReview: how it went', () => {
  it('counts each mode by itself, with its rating before and after', () => {
    const r = review([
      game({ at: FROM - DAY, rating: 980 }), game({ at: FROM + 1, rating: 990 }), game({ at: FROM + 2, rating: 985, result: 'loss' }), game({ at: FROM + 3, rating: 990, result: 'draw' }),
      game({ at: FROM + 4, speed: 'blitz', rating: 700 }), game({ at: TO, rating: 1200 }),
    ]);
    expect(r.speeds.map((s) => [s.speed, s.games, s.won, s.drawn, s.lost, s.rating])).toEqual([
      ['rapid', 3, 1, 1, 1, { start: 980, end: 990 }],
      ['blitz', 1, 1, 0, 0, { start: 700, end: 700 }],
    ]);
  });
  it('leaves out a mode without games, and says which games still wait for the engine', () => {
    const r = review([game({ at: FROM + 1 }), game({ at: FROM + 2, analysed: false }), game({ at: FROM + 3, coached: true })]);
    expect(r.speeds.map((s) => [s.speed, s.games])).toEqual([['rapid', 1]]);
    expect(r.waiting).toBe(1);
  });
  it('is empty without games', () => {
    expect(review([])).toMatchObject({ speeds: [], waiting: 0, best: null, worst: null });
  });
});

describe('weekReview: the worst and the best moment', () => {
  it('takes the costliest move of the week', () => {
    const r = review([game({ at: FROM + 1, slips: [[5, 20], [9, 44, 'safe.fork']] }), game({ at: FROM + 2, speed: 'blitz', slips: [[12, 30]] }), game({ at: FROM - 5, slips: [[3, 80]] })]);
    expect([r.worst!.move.moveNumber, r.worst!.move.winBefore, r.worst!.move.winAfter, r.worst!.spot]).toEqual([9, 90, 46, 'safe.fork']);
  });
  it('takes a Brilliant move before a Great one, a Great one before a found win', () => {
    const found = game({ at: FROM + 1, found: [7] });
    const great = game({ at: FROM + 2, special: [[8, 'great', 30], [15, 'great', 45]] });
    const brilliant = game({ at: FROM + 3, special: [[20, 'brilliant']] });
    expect([review([found]).best!.kind, review([found]).best!.move.moveNumber]).toEqual(['found', 7]);
    expect([review([found, great]).best!.kind, review([found, great]).best!.move.moveNumber]).toEqual(['great', 15]);
    expect(review([found, great, brilliant]).best!.kind).toBe('brilliant');
  });
  it('taking a piece that simply stands there is no best moment', () => {
    expect(review([game({ at: FROM + 1, found: [7], free: [7] })]).best).toBeNull();
    expect(review([game({ at: FROM + 1, found: [7, 9], free: [7] })]).best!.move.moveNumber).toBe(9);
  });
  it('never takes a move of the other player', () => {
    const x = game({ at: FROM + 1, special: [[8, 'brilliant']] });
    x.a!.moves[7].isPlayer = false;
    expect(review([x]).best).toBeNull();
  });
});

describe('weekReview: what changed', () => {
  const weeks = (n: number, o: (i: number) => Partial<Say>, days = 50) => Array.from({ length: n }, (_, i) => game({ at: FROM - DAY - (i % days) * DAY - i, ...o(i) }));
  const now = (n: number, o: (i: number) => Partial<Say>) => Array.from({ length: n }, (_, i) => game({ at: FROM + (i % 6) * DAY + i, ...o(i) }));
  it('says what really changed against the eight weeks before', () => {
    const r = review([...weeks(60, (i) => ({ blunders: i % 3 ? 3 : 4 })), ...now(18, () => ({ blunders: 0 }))]);
    expect(r.speeds[0].changed!.map((c) => [c.id, c.verdict])).toEqual([['blunders', 'better']]);
  });
  it('says nothing of a week with a few games, or without games before it', () => {
    expect(review([...weeks(60, () => ({ blunders: 3 })), ...now(WEEK_MIN - 1, () => ({ blunders: 0 }))]).speeds[0].changed).toBeNull();
    expect(review(now(20, () => ({}))).speeds[0].changed).toBeNull();
  });
  it('hardly ever speaks when nothing changed', () => {
    const rnd = randomFrom(3);
    let spoke = 0;
    const WEEKS = 80;
    for (let k = 0; k < WEEKS; k++) {
      const mood = new Map<number, number>();
      const o = (offset: number) => (i: number): Partial<Say> => {
        const d = offset + (offset ? i % 6 : i % 50);
        if (!mood.has(d)) mood.set(d, rnd());
        const n = () => (rnd() < mood.get(d)! ? 1 : 0);
        return { blunders: n() + n() + n(), result: rnd() < 0.5 ? 'win' : 'loss' };
      };
      const r = review([...weeks(60, o(0)), ...now(14, o(1000))]);
      if (r.speeds[0].changed!.length) spoke++;
    }
    expect(spoke / WEEKS).toBeLessThanOrEqual(0.1);
  });
});
