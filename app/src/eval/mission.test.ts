// The week's one mission: picked from why he loses, a realistic step below his own usual number, checked in his real games.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, LedgerEvent, Mission, MoveRecord, SpotId } from '../contracts/types';
import { EVENTS_VERSION } from '../core/events';
import { MISSION_GAMES, missionGoal, missionName, missionNow, missionReason, missionResults, missionWhy, nextTarget, pickMission, running, soFar } from './mission';

const DAY = 86_400_000;
const NOW = new Date(2027, 0, 6, 18, 0).getTime();         // a Wednesday evening
const MONDAY = new Date(2027, 0, 11).getTime();            // the next Monday

const CAUSE: Partial<Record<SpotId, LedgerEvent['cause']>> = { 'safe.into_take': 'hung_piece', 'threat.ignored': 'missed_threat', 'chance.fork': 'missed_shot' };
interface Say { at: number; speed?: 'blitz' | 'rapid'; result?: GameRecord['result']; spot?: SpotId; unsafe?: number; lowClock?: boolean; flag?: boolean; found?: [number, number] }

let made = 0;
/** One game of 40 moves of his. `spot`: the kind of the one big mistake that lost it; `unsafe`: his unsafe moves. */
function game(o: Say): { g: GameRecord; a: GameAnalysis } {
  const id = `m${++made}`;
  const lost = (o.result ?? 'loss') === 'loss';
  const g = {
    id, source: 'chesscom', playedAt: o.at, speed: o.speed ?? 'rapid', baseSeconds: 600, incrementSeconds: 0, rated: true, playerColor: 'white',
    result: o.result ?? 'loss', termination: o.flag ? 'timeout' : 'checkmate', plyCount: 80, playerName: 'me', opponentName: 'x', pgn: '',
  } as unknown as GameRecord;
  const moves: MoveRecord[] = [];
  const ledger: LedgerEvent[] = [];
  const cost = (n: number, spot: SpotId | undefined, c: number) => ledger.push({
    id: `${id}:${n}`, gameId: id, ply: 2 * n - 1, playedAt: o.at, speed: g.speed, cause: (spot && CAUSE[spot]) ?? 'hung_piece', ...(spot ? { spot } : {}),
    tags: [], phase: 'middlegame', clockState: 'normal', cost: c, fenBefore: '', playedSan: 'x', playedUci: 'a1a2',
  } as LedgerEvent);
  for (let n = 1; n <= 40; n++) {
    // level until his 30th move; a lost game (not on the clock) falls there at one stroke
    const from = lost && !o.flag && n > 30 ? 10 : 50, to = lost && !o.flag && n >= 30 ? 10 : 50;
    const common = { moveNumber: n, phase: 'middlegame', clockState: 'normal', decided: false, fenBefore: '', fenAfter: '', accuracy: 90 } as const;
    moves.push(
      { ...common, ply: 2 * n - 1, color: 'white', isPlayer: true, san: 'x', uci: 'a1a2', winBefore: from, winAfter: to, loss: from - to, clockAfter: 100, timeSpent: 5 } as MoveRecord,
      { ...common, ply: 2 * n, color: 'black', isPlayer: false, san: 'x', uci: 'a1a2', winBefore: 100 - to, winAfter: 100 - to, loss: 0, clockAfter: 100, timeSpent: 5 } as MoveRecord,
    );
  }
  if (lost && !o.flag) cost(30, o.spot, 40);
  for (let k = 0; k < (o.unsafe ?? 0); k++) cost(k + 1, 'safe.into_take', 12);
  const [found, total] = o.found ?? [0, 0];
  const a = {
    id, gameId: id, eventsVersion: EVENTS_VERSION, moves, ledger, threats: [],
    chances: Array.from({ length: total }, (_, k) => ({ id: `${id}:${k}`, gameId: id, ply: 2 * k + 1, kind: 'punish', found: k < found, tags: [], clockState: 'normal', bestIsForcing: false })),
    summary: {
      accuracy: 80, accuracyByPhase: {}, movesByPhase: {}, playerMoves: 40, developedBy10: 3, earlyQueenMoves: 0, samePieceTwice: 0, lowClock: !!o.lowClock, panicClock: false,
      clockAtMove: {}, maxWin: 50, minWin: 10, reachedWinning: false, reachedLosing: false, mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0,
      endgameReached: false, stalemateWhileWinning: false,
    },
  } as unknown as GameAnalysis;
  return { g, a };
}
const many = (n: number, o: (i: number) => Omit<Say, 'at'> & { ago?: number }) => Array.from({ length: n }, (_, i) => {
  const { ago, ...s } = o(i);
  return game({ ...s, at: NOW - (ago ?? 2 + (i % 40)) * DAY });
});
const data = (...lists: { g: GameRecord; a: GameAnalysis }[][]) => {
  const all = lists.flat();
  return [all.map((x) => x.g), Object.fromEntries(all.map((x) => [x.g.id, x.a]))] as const;
};

describe('nextTarget: one step better than his usual number, never out of reach', () => {
  it('asks for about a tenth fewer unsafe moves, in halves', () => {
    expect([5.58, 5.41, 3.6, 3.1, 2.1, 1.2].map((u) => nextTarget('unsafe', u))).toEqual([5, 4.5, 3, 2.5, 1.5, 1]);
  });
  it('never asks for none at all', () => {
    expect(nextTarget('unsafe', 0.3)).toBe(0.5);
    expect(nextTarget('clock', 8)).toBe(10);
  });
  it('asks for at least 5 more of their mistakes in 100, in fives, and never for all of them', () => {
    expect([55, 57.5, 61, 93].map((u) => nextTarget('chances', u))).toEqual([60, 65, 70, 95]);
  });
  it('asks for fewer games very low on time, in tens', () => {
    expect([42, 23, 80].map((u) => nextTarget('clock', u))).toEqual([30, 10, 70]);
  });
});

describe('pickMission: from why he loses', () => {
  it('takes what decided most of his lost games: unsafe moves and ignored threats are the same thing here', () => {
    const [g, a] = data(many(30, (i) => ({ spot: i % 3 === 0 ? 'chance.fork' : i % 3 === 1 ? 'safe.into_take' : 'threat.ignored', unsafe: 1 })));
    const m = pickMission(g, a, NOW)!;
    expect(m.kind).toBe('unsafe');
    expect(m.why).toEqual({ n: 20, of: 30 });
  });
  it('takes missed chances when those lose his games, and the clock when that does', () => {
    const [g, a] = data(many(30, (i) => ({ spot: i % 4 ? 'chance.fork' : 'safe.into_take', found: [1, 2] })));
    expect(pickMission(g, a, NOW)!.kind).toBe('chances');
    const [g2, a2] = data(many(30, (i) => (i % 3 ? { flag: true, lowClock: true } : { spot: 'safe.into_take' })));
    expect(pickMission(g2, a2, NOW)!.kind).toBe('clock');
  });
  it('gives each mode its own number, from his own games of the last three months', () => {
    const [g, a] = data(
      many(20, () => ({ spot: 'safe.into_take', unsafe: 1 })),                                   // 2 in 40 moves: 5 in 100
      many(20, () => ({ speed: 'blitz', spot: 'safe.into_take', unsafe: 3 })),                   // 4 in 40: 10 in 100
      many(20, () => ({ spot: 'safe.into_take', unsafe: 30, ago: 200 })),                        // long ago
    );
    const m = pickMission(g, a, NOW)!;
    expect(m.targets.rapid!.usual).toBeCloseTo(5);
    expect(m.targets.rapid!.target).toBe(4.5);
    expect(m.targets.blitz!.usual).toBeCloseTo(10);
    expect(m.targets.blitz!.target).toBe(9);
  });
  it('leaves out a mode he hardly played, and gives none when there is nothing to go by', () => {
    const few = many(MISSION_GAMES - 1, () => ({ speed: 'blitz', spot: 'safe.into_take' }));
    const [g, a] = data(many(20, () => ({ spot: 'safe.into_take' })), few);
    expect(Object.keys(pickMission(g, a, NOW)!.targets)).toEqual(['rapid']);
    expect(pickMission(...data(few), NOW)).toBeNull();
  });
  it('begins now, never before, and ends with the week; late in a week it takes the next one too', () => {
    const [g, a] = data(many(20, () => ({ spot: 'safe.into_take' })));
    const m = pickMission(g, a, NOW)!;
    expect([m.id, m.from, m.to]).toEqual(['2027-W01', NOW, MONDAY]);
    const saturday = NOW + 3 * DAY;
    expect(pickMission(g, a, saturday)!.to).toBe(new Date(2027, 0, 18).getTime());
  });
  it('is the same every time it is worked out', () => {
    const [g, a] = data(many(30, () => ({ spot: 'safe.into_take', unsafe: 1 })));
    expect(pickMission(g, a, NOW)).toEqual(pickMission([...g].reverse(), a, NOW));
  });
});

const mission: Mission = { id: '2027-W01', from: NOW, to: MONDAY, kind: 'unsafe', targets: { rapid: { target: 4, usual: 5 } }, why: { n: 20, of: 30 } };

describe('a player with hardly any lost games', () => {
  it('begins with safe moves', () => {
    const [g, a] = data(many(20, () => ({ result: 'win', unsafe: 2 })), many(3, () => ({ spot: 'chance.fork' })));
    expect(pickMission(g, a, NOW)).toMatchObject({ kind: 'unsafe', why: { n: 0, of: 3 } });
  });
});

describe('missionNow: one mission at a time', () => {
  it('keeps the running one, and picks a new one only when it is over', () => {
    const [g, a] = data(many(20, () => ({ spot: 'safe.into_take' })));
    expect(missionNow([mission], g, a, NOW + DAY)).toEqual({ mission, fresh: false });
    const next = missionNow([mission], g, a, MONDAY + 1);
    expect([next!.fresh, next!.mission.id]).toEqual([true, '2027-W02']);
    expect(running([mission], MONDAY)).toBeUndefined();
  });
  it('never gives two missions one name', () => {
    // the one made on a Saturday ran over the next week; the one after it begins in a week of its own
    const saturday = { ...mission, from: NOW + 3 * DAY, to: MONDAY + 7 * DAY };
    const [g, a] = data(many(20, () => ({ spot: 'safe.into_take' })));
    expect(missionNow([saturday], g, a, MONDAY + 8 * DAY)!.mission.id).toBe('2027-W03');
  });
});

describe('missionResults: checked by itself', () => {
  const after = (n: number, unsafe: number, o: Partial<Say> = {}) => Array.from({ length: n }, (_, i) => game({ at: NOW + (i + 1) * 3_600_000, result: 'win', unsafe, ...o }));
  const results = (list: ReturnType<typeof after>, now = NOW + 2 * DAY) => missionResults(mission, ...data(list), now);
  it('counts only games of the mission, since he got it', () => {
    const [r] = results([...after(6, 1), ...after(3, 9, { at: NOW - 1000 }), ...after(3, 9, { speed: 'blitz' })]);
    expect(r).toMatchObject({ speed: 'rapid', games: 6, state: 'on' });
    expect(r.value).toBeCloseTo(2.5);
  });
  it('says over the target while it runs, and too few games below five', () => {
    expect(results(after(6, 2))[0].state).toBe('off');                       // 5 in 100
    expect(results(after(4, 0))[0].state).toBe('few');
    expect(results([])[0]).toMatchObject({ games: 0, value: null, state: 'none' });
  });
  it('is met or not once the week is over; with too few games it is neither', () => {
    expect(results(after(6, 1), MONDAY)[0].state).toBe('met');
    expect(results(after(6, 2), MONDAY)[0].state).toBe('missed');
    expect(results(after(3, 0), MONDAY)[0].state).toBe('few');
  });
  it('does not call it missed when only the rounding differs', () => {
    // 42 unsafe in 1,040 moves: 4.04, and the page shows 4.0
    const [r] = results([...after(16, 2), ...after(10, 1)], MONDAY);
    expect(r.value).toBeCloseTo(4.04, 2);
    expect(r.state).toBe('met');
  });
});

describe('the words', () => {
  it('say what to reach and how it goes, as short as the page needs', () => {
    expect(missionName('unsafe')).toBe('Fewer unsafe moves');
    expect(missionGoal('unsafe', 4)).toBe('at most 4 unsafe moves in 100');
    expect(missionGoal('unsafe', 4.5)).toBe('at most 4.5 unsafe moves in 100');
    expect(missionGoal('unsafe', 1)).toBe('at most 1 unsafe move in 100');
    expect(missionGoal('chances', 60)).toBe('use at least 60 in 100 of their mistakes');
    expect(missionGoal('clock', 30)).toBe('very low on time in at most 3 of 10 games');
    expect(soFar('unsafe', { games: 4, value: 2.14 })).toBe('4 games, 2.1');
    expect(soFar('unsafe', { games: 1, value: 0 })).toBe('1 game, 0.0');
    expect(soFar('chances', { games: 9, value: 58.3 })).toBe('9 games, 58 in 100');
    expect(soFar('clock', { games: 10, value: 20 })).toBe('10 games, 2 of 10');
    expect(soFar('clock', { games: 7, value: 14.3 })).toBe('7 games, 1.4 of 10');
  });
  it('says why this mission', () => {
    expect(missionWhy(mission)).toBe('A move that was not safe, or a threat you did not stop, decided 20 of your 30 lost games in the last 3 months.');
    expect(missionWhy({ ...mission, kind: 'chances' })).toBe('A chance you missed decided 20 of your 30 lost games in the last 3 months.');
    expect(missionWhy({ ...mission, kind: 'clock' })).toBe('In 20 of your 30 lost games in the last 3 months your time ran out while your position was still fine.');
    // too few lost games to read anything from them
    expect(missionWhy({ ...mission, why: { n: 0, of: 3 } })).toBe('You have too few lost games to choose from your own reasons yet, so it begins with the basics: safe moves.');
  });
});

it('the reason is told with the numbers of today, not of the day he got the mission', () => {
  const [g, a] = data(many(20, () => ({ spot: 'safe.into_take', unsafe: 1 })));
  const m = pickMission(g, a, NOW)!;
  expect(missionWhy(m)).toBe('A move that was not safe, or a threat you did not stop, decided 20 of your 20 lost games in the last 3 months.');
  const [g2, a2] = data(many(3, () => ({ spot: 'safe.into_take', unsafe: 1, ago: 1 })), many(2, () => ({ spot: 'chance.fork', ago: 1 })));
  expect(missionReason(m, [...g, ...g2], { ...a, ...a2 }, NOW)).toBe('A move that was not safe, or a threat you did not stop, decided 23 of your 25 lost games in the last 3 months.');
  // nothing to tell now: as it was
  expect(missionReason(m, [], {}, NOW)).toBe(missionWhy(m));
});
