import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, LedgerEvent, SpotId } from '../contracts/types';
import { EVENTS_VERSION } from '../core/events';
import { FRAMEWORK } from '../framework/lines';
import {
  FOCUS_RECENT, SPOTS, SPOT_ORDER, focusGames, focusSpots, isSpotId, recentGames, recentSpots, spotCoachLabel, spotLabel, spotsWaiting, topSpots,
} from './spots';
import { weeklyEvaluations } from './weekly';

const DAY = 86_400_000;

function game(id: string, day: number): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt: day * DAY, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: `opp-${id}`,
    result: 'loss', termination: 'resignation', plyCount: 60,
  } as GameRecord;
}

function analysis(g: GameRecord, costs: Partial<Record<SpotId, number>>, version = EVENTS_VERSION): GameAnalysis {
  const ledger = Object.entries(costs).map(([spot, cost], i) => ({
    id: `${g.id}:${i + 1}`, gameId: g.id, ply: i + 1, playedAt: g.playedAt, speed: g.speed, cause: 'quiet_mistake',
    spot: spot as SpotId, tags: [], phase: 'middlegame', clockState: 'normal', cost, fenBefore: '', playedSan: 'e4', playedUci: 'e2e4',
  })) as LedgerEvent[];
  return { id: g.id, gameId: g.id, ledger, eventsVersion: version } as unknown as GameAnalysis;
}

function batch(prefix: string, start: number, n: number, costs: Partial<Record<SpotId, number>>, version = EVENTS_VERSION) {
  const games: GameRecord[] = [];
  const analyses: Record<string, GameAnalysis> = {};
  for (let i = 0; i < n; i++) {
    const g = game(`${prefix}${i}`, start + i);
    games.push(g);
    analyses[g.id] = analysis(g, costs, version);
  }
  return { games, analyses };
}
const merge = (...parts: { games: GameRecord[]; analyses: Record<string, GameAnalysis> }[]) =>
  ({ games: parts.flatMap((p) => p.games), analyses: Object.assign({}, ...parts.map((p) => p.analyses)) as Record<string, GameAnalysis> });

describe('the list of weak spots', () => {
  it('every kind has a short name and belongs to one of the questions; a move that was not safe has the shield', () => {
    const lines = FRAMEWORK.map((l) => l.id);
    expect(SPOT_ORDER).toHaveLength(Object.keys(SPOTS).length);
    for (const id of SPOT_ORDER) {
      const s = SPOTS[id];
      expect(s.id).toBe(id);
      expect(lines).toContain(s.line);
      // the saved id keeps its old first word: "safe." is now Threat? with the shield
      expect(s.line).toBe(id.startsWith('safe.') ? 'threat' : id.slice(0, id.indexOf('.')));
      expect(s.shield).toBe(id.startsWith('safe.'));
      expect(s.name.length).toBeGreaterThan(8);
      expect(s.name.split(' ').length).toBeLessThanOrEqual(9);
      expect(s.name).not.toMatch(/[.!?]$/);
    }
  });

  it('a word is one of the words of its question', () => {
    for (const id of SPOT_ORDER) {
      const s = SPOTS[id];
      if (s.word) expect(FRAMEWORK.find((l) => l.id === s.line)!.words).toContain(s.word);
    }
  });

  it('the kinds without a pattern to see are not "named": the engine\'s line and calm weaker moves', () => {
    expect(SPOT_ORDER.filter((id) => !SPOTS[id].named).sort()).toEqual(
      ['better.calm', 'better.endgame', 'better.opening', 'better.winning', 'chance.later', 'safe.later'],
    );
  });

  it('knows its own ids, and labels a kind with its question', () => {
    expect(isSpotId('safe.into_take')).toBe(true);
    expect(isSpotId('hung_piece')).toBe(false);
    expect(isSpotId('toString')).toBe(false);
    expect(spotLabel('safe.into_take')).toBe('Threat? Moving a piece where it gets taken');
    // the coach also hears that the move itself was not safe, at the end, so "?)" never ends a sentence early
    expect(spotCoachLabel('safe.into_take')).toBe('Threat? Moving a piece where it gets taken (Safe?)');
    expect(spotCoachLabel('threat.ignored')).toBe('Threat? Leaving an attacked piece');
  });
});

describe('topSpots', () => {
  it('is empty with no games or no analysed game', () => {
    expect(topSpots([], {}, { speed: 'all' })).toEqual([]);
    expect(topSpots([game('a', 1)], {}, { speed: 'all' })).toEqual([]);
  });

  it('ranks kinds by what they cost per game, and says their share', () => {
    const { games, analyses } = batch('g', 100, 10, { 'safe.into_take': 20, 'chance.free_piece': 5, 'better.calm': 25 });
    const out = topSpots(games, analyses, { speed: 'all', weighted: false });
    expect(out.map((s) => s.spot)).toEqual(['better.calm', 'safe.into_take', 'chance.free_piece']);
    expect(out[1].costPerGame).toBeCloseTo(20);
    expect(out[1].share).toBeCloseTo(40);
    expect(out[1].n).toBe(10);
    expect(out[1].info).toBe(SPOTS['safe.into_take']);
    expect(out[1].exampleEventIds).toHaveLength(3);
  });

  it('named: only kinds with a pattern to see; the share still counts everything', () => {
    const { games, analyses } = batch('g', 100, 10, { 'safe.into_take': 20, 'chance.free_piece': 5, 'better.calm': 25 });
    const out = topSpots(games, analyses, { speed: 'all', weighted: false, named: true, limit: 1 });
    expect(out.map((s) => s.spot)).toEqual(['safe.into_take']);
    expect(out[0].share).toBeCloseTo(40);
  });

  it('leaves out games that still wait to be counted with the current rules', () => {
    const now = batch('n', 200, 4, { 'safe.fork': 10 });
    const old = batch('o', 100, 6, { 'safe.fork': 90 }, EVENTS_VERSION - 1);
    const all = merge(now, old);
    const out = topSpots(all.games, all.analyses, { speed: 'all', weighted: false });
    expect(out[0].costPerGame).toBeCloseTo(10);
    expect(out[0].n).toBe(4);
    expect(spotsWaiting(all.games, all.analyses)).toBe(6);
    expect(spotsWaiting(now.games, now.analyses)).toBe(0);
  });
});

describe('focusSpots: what to work on first', () => {
  it('gives the three costliest named kinds of the latest 100 counted games', () => {
    expect(FOCUS_RECENT).toBe(100);
    const recent = batch('r', 1000, 100, { 'safe.into_take': 20, 'threat.ignored': 12, 'chance.free_piece': 5, 'chance.fork': 2, 'better.calm': 40, 'safe.later': 30 });
    const earlier = batch('e', 100, 40, { 'chance.mate': 99 });
    const all = merge(recent, earlier);
    const out = focusSpots(all.games, all.analyses);
    expect(out.map((f) => f.leak.spot)).toEqual(['safe.into_take', 'threat.ignored', 'chance.free_piece']);
    expect(out[0].leak.costPerGame).toBeCloseTo(20);
  });

  it('says what the same kind cost before, when there are 20 earlier games', () => {
    const recent = batch('r', 1000, 100, { 'safe.into_take': 10 });
    const few = merge(recent, batch('e', 100, 19, { 'safe.into_take': 30 }));
    expect(focusSpots(few.games, few.analyses)[0].before).toBeNull();
    const enough = merge(recent, batch('e', 100, 20, { 'safe.into_take': 30 }));
    expect(focusSpots(enough.games, enough.analyses)[0].before).toBeCloseTo(30);
    const never = merge(recent, batch('e', 100, 20, { 'safe.fork': 30 }));
    expect(focusSpots(never.games, never.analyses)[0].before).toBe(0);
  });

  it('with fewer than 100 games: looks at all of them and has no "before"', () => {
    const some = merge(batch('r', 1000, 10, { 'safe.into_take': 10 }), batch('e', 100, 50, { 'safe.into_take': 30, 'chance.fork': 50 }));
    const out = focusSpots(some.games, some.analyses);
    expect(out.map((f) => f.leak.spot)).toEqual(['chance.fork', 'safe.into_take']);
    expect(out[1].leak.costPerGame).toBeCloseTo((10 * 10 + 50 * 30) / 60);
    expect(out.every((f) => f.before === null)).toBe(true);
    expect(focusGames(some.games, some.analyses)).toBe(60);
  });

  it('is empty with no counted games', () => {
    expect(focusSpots([], {})).toEqual([]);
  });
});

describe('focusGames: how many games the weak spots look at', () => {
  it('is 0 with no counted game', () => {
    expect(focusGames([], {})).toBe(0);
    const old = batch('o', 100, 6, { 'safe.fork': 90 }, EVENTS_VERSION - 1);
    expect(focusGames(old.games, old.analyses)).toBe(0);
  });

  it('is the number of counted games while there are fewer than 100', () => {
    const few = batch('r', 100, 4, { 'safe.into_take': 10 });
    expect(focusGames(few.games, few.analyses)).toBe(4);
  });

  it('is never more than the latest 100', () => {
    const many = batch('r', 100, 105, { 'safe.into_take': 10 });
    expect(focusGames(many.games, many.analyses)).toBe(100);
  });
});

describe('recentSpots: one window for Train, Progress and the coach', () => {
  // 100 recent games where a fork costs most, and 300 older ones where leaving a piece hangs costs far more:
  // over all games (recent ones weighted more) the old habit wins, over the latest 100 the fork does
  const recent = batch('r', 1000, 100, { 'safe.fork': 20, 'threat.ignored': 10, 'chance.free_piece': 5 });
  const older = batch('e', 100, 300, { 'threat.ignored': 60 });
  const all = merge(recent, older);

  it('is what training aims at, exactly: the same kinds, the same numbers, the same order', () => {
    const focus = focusSpots(all.games, all.analyses).map((f) => f.leak);
    const progress = recentSpots(all.games, all.analyses, { speed: 'all', named: true, limit: 3 });
    expect(progress).toEqual(focus);
    expect(progress.map((s) => s.spot)).toEqual(['safe.fork', 'threat.ignored', 'chance.free_piece']);
    // the old all-games list told another story: the page and the training did not agree
    expect(topSpots(all.games, all.analyses, { speed: 'all', named: true })[0].spot).toBe('threat.ignored');
  });

  it('looks at the latest 100 counted games of the speed, newest first', () => {
    const games = recentGames(all.games, all.analyses);
    expect(games).toHaveLength(FOCUS_RECENT);
    expect(games[0].id).toBe('r99');
    expect(games.every((g) => g.id.startsWith('r'))).toBe(true);
    // a speed with no games: nothing, and the caption has no number to give
    expect(recentGames(all.games, all.analyses, 'rapid')).toEqual([]);
    expect(focusGames(all.games, all.analyses, 'rapid')).toBe(0);
    expect(recentSpots(all.games, all.analyses, { speed: 'rapid' })).toEqual([]);
  });

  it('counts each game of the window the same, and keeps the kinds without a pattern unless asked', () => {
    const out = recentSpots(all.games, all.analyses, { speed: 'blitz' });
    expect(out[0].costPerGame).toBeCloseTo(20);
    expect(out[0].share).toBeCloseTo(100 * 20 / 35);
    expect(focusGames(all.games, all.analyses, 'blitz')).toBe(100);
  });
});

describe("the week's costliest weak spot", () => {
  // The weekly page also scores skills from each game's moves and summary; these games have plain ones.
  const summary = {
    accuracy: 80, accuracyByPhase: {}, playerMoves: 10, movesByPhase: {}, developedBy10: 3, castledByMove: 8,
    earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {},
    maxWin: 60, minWin: 40, reachedWinning: false, reachedLosing: false,
    mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: false,
    stalemateWhileWinning: false,
  };
  const withMoves = (a: Record<string, GameAnalysis>) =>
    Object.fromEntries(Object.entries(a).map(([id, x]) => [id, { ...x, moves: [], chances: [], threats: [], summary }])) as unknown as Record<string, GameAnalysis>;

  it('a week whose games hold a named weak spot gets that spot', () => {
    const { games, analyses } = batch('w', 100, 3, { 'safe.into_take': 20, 'chance.free_piece': 5, 'better.calm': 25 });
    const weeks = weeklyEvaluations(games, withMoves(analyses), 'all');
    expect(weeks.length).toBeGreaterThan(0);
    expect(weeks[0].topSpot).toBe('safe.into_take');
  });

  it('a week counted by older rules has no weak spot', () => {
    const { games, analyses } = batch('o', 100, 3, { 'safe.into_take': 20 }, EVENTS_VERSION - 1);
    const weeks = weeklyEvaluations(games, withMoves(analyses), 'all');
    expect(weeks.length).toBeGreaterThan(0);
    expect(weeks[0]).not.toHaveProperty('topSpot');
  });
});
