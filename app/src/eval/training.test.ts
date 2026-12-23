// "Is it working?": what he trained, and whether that mistake really comes up less in his real games since.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, SpotId, VisionAttempt } from '../contracts/types';
import { EVENTS_VERSION } from '../core/events';
import type { RushRun } from '../rush/types';
import type { TrainerAnswer } from '../trainer/types';
import { randomFrom } from './chance';
import { EFFECT_MIN, TRAINED_MIN, trainedKinds, trainingEffects, type Trained } from './training';

const DAY = 86_400_000;
const T0 = new Date(2027, 1, 1, 12, 0).getTime();

const answers = (n: number, spot: SpotId | undefined, at = T0, over: Partial<TrainerAnswer> = {}): TrainerAnswer[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${spot}${at}${i}`, at: at + i * 1000, mode: 'aim', kind: 'puzzle', itemId: `p${i}`, ok: true, ms: 1, ...(spot ? { spot } : {}), ...over }));
const run = (at: number, focus: RushRun['focus'], items: number, over: Partial<RushRun> = {}): RushRun =>
  ({ id: `r${at}`, at, mode: 'clock5', focus, score: 0, strikes: 0, ms: 1, items: Array.from({ length: items }, () => ({})) as RushRun['items'], ...over });
const looks = (n: number, at = T0): VisionAttempt[] => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, at: at + i }) as VisionAttempt);

describe('trainedKinds: what he really practised', () => {
  it('takes the weak spot of every answer, from the first one on, the most practised first', () => {
    const t = trainedKinds([], [...answers(12, 'chance.fork', T0), ...answers(15, 'safe.fork', T0 + DAY)], []);
    expect(t.map((x) => [x.id, x.since, x.items])).toEqual([['safe.fork', T0 + DAY, 15], ['chance.fork', T0, 12]]);
  });
  it('leaves out a spot he only met a few times, and answers that train no spot', () => {
    expect(trainedKinds([], [...answers(TRAINED_MIN - 1, 'chance.fork'), ...answers(40, undefined)], [])).toEqual([]);
  });
  it('counts the old rushes by what they aimed at, shared among their spots, and the new ones only by their answers', () => {
    const old = run(T0, ['safe.into_take', 'safe.exposed'], 24);
    const t = trainedKinds([old, run(T0 + DAY, ['chance.mate'], 50, { start: 900 })], [], []);
    expect(t.map((x) => [x.id, x.items])).toEqual([['safe.into_take', 12], ['safe.exposed', 12]]);
  });
  it('knows Board vision by its own records', () => {
    expect(trainedKinds([], [], looks(30)).map((x) => [x.id, x.since, x.items])).toEqual([['vision', T0, 30]]);
  });
});

/** Games on their own days, `perDay` a day; `times`: how often the mistake came up in game i. */
function season(n: number, from: number, times: (i: number) => number, over: Partial<GameRecord> = {}, spot: SpotId = 'chance.fork') {
  const games: GameRecord[] = [], analyses: Record<string, GameAnalysis> = {};
  for (let i = 0; i < n; i++) {
    const id = `${from}-${over.speed ?? 'rapid'}-${i}`;
    games.push({ id, source: 'chesscom', playedAt: from + Math.floor(i / 3) * DAY + (i % 3) * 3_600_000, speed: 'rapid', baseSeconds: 600, incrementSeconds: 0, rated: true, result: 'win', termination: 'checkmate', plyCount: 60, ...over } as GameRecord);
    analyses[id] = {
      id, gameId: id, eventsVersion: EVENTS_VERSION, moves: [],
      ledger: Array.from({ length: times(i) }, (_, k) => ({ id: `${id}:${k}`, gameId: id, ply: k, spot, cause: 'missed_shot', cost: 20 })),
    } as unknown as GameAnalysis;
  }
  return { games, analyses };
}
const join = (...s: ReturnType<typeof season>[]) => ({ games: s.flatMap((x) => x.games), analyses: Object.assign({}, ...s.map((x) => x.analyses)) as Record<string, GameAnalysis> });
const fork: Trained = { id: 'chance.fork', since: T0, last: T0, items: 20 };
const before = (times: (i: number) => number, n = 90) => season(n, T0 - 60 * DAY, times);
const effect = (s: ReturnType<typeof join>, speed: 'blitz' | 'rapid' = 'rapid') => trainingEffects(s.games, s.analyses, [fork], speed)[0];

describe('trainingEffects: his real games before and since', () => {
  it('is too early to say with only a few games since, and says how many are missing', () => {
    const e = effect(join(before(() => 1), season(7, T0 + DAY, () => 0)));
    expect(e).toMatchObject({ verdict: 'early', missing: EFFECT_MIN - 7, before: { games: 90, rate: 10 }, after: { games: 7, rate: 0 } });
  });
  it('sees a mistake that really comes up less', () => {
    const e = effect(join(before((i) => (i % 2 ? 2 : 1)), season(60, T0 + DAY, (i) => (i % 4 ? 0 : 1))));
    expect(e.verdict).toBe('less');
    expect(e.before!.rate).toBeCloseTo(15);
    expect(e.after.rate).toBeCloseTo(2.5);
  });
  it('sees one that really comes up more', () => {
    expect(effect(join(before((i) => (i % 4 ? 0 : 1)), season(60, T0 + DAY, () => 2))).verdict).toBe('more');
  });
  it('calls nothing better that a longer clock can explain', () => {
    const more = { baseSeconds: 1800 };
    expect(effect(join(before((i) => (i % 2 ? 2 : 1)), season(60, T0 + DAY, () => 0, more))).verdict).toBe('open');
  });
  it('reads one speed only, and only the last 100 games before', () => {
    const old = season(300, T0 - 400 * DAY, () => 5);
    const s = join(old, before(() => 1, 100), season(30, T0 + DAY, () => 1), season(40, T0 + DAY, () => 9, { speed: 'blitz', baseSeconds: 180 }));
    const e = effect(s);
    expect(e.before).toEqual({ games: 100, rate: 10 });
    expect(e.after).toEqual({ games: 30, rate: 10 });
    expect(e.verdict).toBe('open');
  });
  it('has nothing to compare with when he hardly played before', () => {
    const e = effect(join(before(() => 1, 5), season(30, T0 + DAY, () => 0)));
    expect([e.verdict, e.before]).toEqual(['new', null]);
  });
  it('looks at pieces left unprotected for Board vision', () => {
    const s = join(before(() => 1), season(30, T0 + DAY, () => 1));
    for (const a of Object.values(s.analyses)) for (const l of a.ledger) l.cause = 'hung_piece';
    const e = trainingEffects(s.games, s.analyses, [{ ...fork, id: 'vision' }], 'rapid')[0];
    expect([e.before!.rate, e.after.rate]).toEqual([10, 10]);
  });
  it('hardly ever speaks when training did nothing, even when he looks after every few games', () => {
    const rnd = randomFrom(7);
    let once = 0, ever = 0;
    const SEASONS = 120;
    for (let k = 0; k < SEASONS; k++) {
      // some days are bad and some are good, as in real life
      const mood = new Map<number, number>();
      const times = (i: number) => {
        const day = Math.floor(i / 3);
        if (!mood.has(day)) mood.set(day, rnd() * 0.9);
        return (rnd() < mood.get(day)! ? 1 : 0) + (rnd() < mood.get(day)! ? 1 : 0);
      };
      const b = before(times);
      mood.clear();
      const s = season(90, T0 + DAY, times);
      const spoke = [21, 30, 45, 60, 75, 90].map((n) => {
        const v = effect(join(b, { games: s.games.slice(0, n), analyses: s.analyses })).verdict;
        return v === 'less' || v === 'more';
      });
      if (spoke[2]) once++;
      if (spoke.some(Boolean)) ever++;
    }
    expect(once / SEASONS).toBeLessThanOrEqual(0.03);
    expect(ever / SEASONS).toBeLessThanOrEqual(0.08);
  });
});
