import { describe, expect, it } from 'vitest';
import type {
  ChanceEvent, ClockState, GameAnalysis, GameRecord, GameSummary, LedgerEvent, MoveLabel, MoveRecord, Matrix,
} from '../contracts/types';
import {
  wilson, gameWeights, eligibleGames, computeMatrix, allSkills, topLeaks, findEvent,
  weekIdOf, weeklyEvaluations, openingsTable, peersMatrix, LEAK_NAMES, SKILL_NAMES,
} from './index';
import { EVENTS_VERSION } from '../core/events';
import { SPECIAL_VERSION } from '../core/special';
import { OPPONENT_VERSION } from '../core/opponent';
import { fingerprint, positionKey, type Book } from '../core/openings';
import { scaledAccuracy } from '../core/win';

// ---------- fixtures ----------

const T0 = new Date(2026, 10, 18, 12, 0).getTime(); // Wed 18 Nov 2026, local noon

function game(id: string, o: Partial<GameRecord> = {}): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt: T0, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
    result: 'win', termination: 'resignation', plyCount: 20, ...o,
  };
}

function move(ply: number, o: Partial<MoveRecord> = {}): MoveRecord {
  const loss = o.loss ?? 0;
  const label: MoveLabel = loss > 20 ? 'blunder' : loss > 10 ? 'mistake' : loss > 5 ? 'inaccuracy' : 'best';
  return {
    ply, moveNumber: Math.ceil(ply / 2), color: ply % 2 ? 'white' : 'black', isPlayer: ply % 2 === 1,
    san: 'e4', uci: 'e2e4', fenBefore: '', fenAfter: '', winBefore: 50, winAfter: 50 - loss, loss,
    accuracy: 100 - loss, label, whiteWinAfter: 50, phase: 'middlegame', clockState: 'normal', decided: false,
    timeSpent: 5, ...o,
  };
}

function summary(o: Partial<GameSummary> = {}): GameSummary {
  return {
    accuracy: 80, accuracyByPhase: {}, playerMoves: 10, movesByPhase: {}, developedBy10: 3, castledByMove: 8,
    earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {},
    maxWin: 60, minWin: 40, reachedWinning: false, reachedLosing: false,
    mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: false,
    stalemateWhileWinning: false, ...o,
  };
}

function ledger(gameId: string, ply: number, cause: LedgerEvent['cause'], cost: number, o: Partial<LedgerEvent> = {}): LedgerEvent {
  return {
    id: `${gameId}:${ply}`, gameId, ply, playedAt: T0, speed: 'blitz', cause, tags: [], phase: 'middlegame',
    clockState: 'normal', cost, fenBefore: '', playedSan: 'e4', playedUci: 'e2e4', ...o,
  };
}

function shot(gameId: string, ply: number, found: boolean): ChanceEvent {
  return {
    id: `${gameId}:${ply}:chance`, gameId, ply, playedAt: T0, speed: 'blitz', kind: 'winning_shot', found,
    tags: ['fork'], bestIsForcing: true, clockState: 'normal',
  };
}

/** 20 plies; the player's moves are the odd plies. `over` replaces chosen plies. */
function analysis(
  id: string, over: Record<number, Partial<MoveRecord>>, led: LedgerEvent[], o: Partial<GameAnalysis> = {},
  clock: ClockState = 'normal', sum: Partial<GameSummary> = {},
): GameAnalysis {
  const moves = Array.from({ length: 20 }, (_, i) => move(i + 1, { clockState: clock, ...(over[i + 1] ?? {}) }));
  return {
    id, gameId: id, budgetVersion: 'x', analysedAt: T0, status: 'complete', moves, ledger: led,
    chances: [], threats: [], summary: summary(sum), ...o,
  };
}

function threeGames() {
  const games = [
    game('g1', { playedAt: T0 }),
    game('g2', { playedAt: T0 + 3_600_000 * 3, result: 'loss' }),
    game('g3', { playedAt: T0 + 3_600_000 * 6 }),
  ];
  const analyses: Record<string, GameAnalysis> = {
    g1: analysis('g1', { 5: { loss: 15 } }, [ledger('g1', 5, 'hung_piece', 15)],
      { chances: [shot('g1', 7, true), shot('g1', 9, false)] }, 'normal', { accuracy: 80 }),
    g2: analysis('g2', { 7: { loss: 25 }, 9: { loss: 6 } },
      [ledger('g2', 7, 'walked_into_tactic', 25, { unpunished: true }), ledger('g2', 9, 'quiet_mistake', 6)],
      { chances: [shot('g2', 11, true)] }, 'normal', { accuracy: 70, lowClock: true }),
    g3: analysis('g3', { 17: { loss: 30, decided: true }, 19: { decided: true } },
      [ledger('g3', 17, 'hung_piece', 30)], {}, 'unknown', { accuracy: 90 }),
  };
  return { games, analyses };
}

const skill = (m: Matrix, id: string) => allSkills(m).find((s) => s.id === id)!;

// ---------- tests ----------

describe('stats', () => {
  it('wilson(50, 100) is about 0.418 to 0.582', () => {
    const r = wilson(50, 100);
    expect(r.low).toBeCloseTo(0.418, 2);
    expect(r.high).toBeCloseTo(0.582, 2);
  });
  it('weights halve after 50 games', () => {
    const games = Array.from({ length: 101 }, (_, i) => game(`g${i}`, { playedAt: T0 - i * 1000 }));
    const w = gameWeights(games, 50);
    expect(w.get('g0')).toBe(1);
    expect(w.get('g50')).toBeCloseTo(0.5, 10);
    expect(w.get('g100')).toBeCloseTo(0.25, 10);
  });
});

describe('matrix', () => {
  it('scores safety, spotting chances, time trouble and the headline on 3 games', () => {
    const { games, analyses } = threeGames();
    const m = computeMatrix(games, analyses, { speed: 'blitz', weighted: false });
    expect(m.gamesUsed).toBe(3);

    const safety = skill(m, 'safety');
    expect(safety.n).toBe(28); // 10 + 10 + 8 (two decided moves left out)
    expect(safety.value).toBeCloseTo((26 / 28) * 100, 6);
    expect(safety.status).toBe('early');
    expect(safety.low!).toBeLessThan(safety.value!);
    expect(safety.high!).toBeGreaterThan(safety.value!);

    const spot = skill(m, 'spotting_chances');
    expect(spot.n).toBe(3);
    expect(spot.value).toBeCloseTo(200 / 3, 6);

    const tt = skill(m, 'time_trouble');
    expect(tt.n).toBe(2); // g3 has no clock times
    expect(tt.value).toBeCloseTo(50, 6);

    const h = m.headline;
    expect(h.games).toBe(3);
    expect(h.accuracy).toBeCloseTo(80, 6);
    expect(h.mistakesPerGame.inaccuracy).toBeCloseTo(1 / 3, 6);
    expect(h.mistakesPerGame.mistake).toBeCloseTo(1 / 3, 6);
    expect(h.mistakesPerGame.blunder).toBeCloseTo(2 / 3, 6);
    expect(h.lossPerGame).toBeCloseTo(76 / 3, 6);
    expect(h.unpunishedShare).toBeCloseTo(100 / 3, 6);
  });

  it('leaves out bullet, daily, coached, short and unanalysed games', () => {
    const { games, analyses } = threeGames();
    const extra = [
      game('bullet', { speed: 'bullet' }), game('daily', { speed: 'daily' }),
      game('coached', { source: 'app', coached: true }), game('short', { plyCount: 9 }), game('noanalysis'),
      game('rapid', { speed: 'rapid' }),
    ];
    for (const g of extra) if (g.id !== 'noanalysis') analyses[g.id] = analysis(g.id, {}, []);
    const all = [...games, ...extra];
    expect(eligibleGames(all, analyses, 'blitz').map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(eligibleGames(all, analyses, 'all').map((g) => g.id)).toEqual(['g1', 'g2', 'g3', 'rapid']);
    expect(computeMatrix(all, analyses, { speed: 'blitz' }).gamesUsed).toBe(3);
  });

  it('returns every skill with status none for zero games', () => {
    const m = computeMatrix([], {}, { speed: 'all' });
    const skills = allSkills(m);
    expect(skills.length).toBe(Object.keys(SKILL_NAMES).length);
    for (const s of skills) {
      expect(s.status).toBe('none');
      expect(s.value).toBeNull();
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.help.length).toBeGreaterThan(0);
    }
    expect(m.headline.accuracy).toBeNull();
    expect(m.headline.unpunishedShare).toBeNull();
  });
});

describe('leaks and openings', () => {
  it('ranks leaks by cost per game and finds events', () => {
    const { games, analyses } = threeGames();
    const leaks = topLeaks(games, analyses, { speed: 'blitz', weighted: false });
    expect(leaks[0].cause).toBe('hung_piece');
    expect(leaks[0].costPerGame).toBeCloseTo(15, 6);
    expect(leaks[0].exampleEventIds).toEqual(['g3:17', 'g1:5']);
    expect(leaks[0].name).toBe(LEAK_NAMES.hung_piece.name);
    expect(leaks.reduce((s, l) => s + l.share, 0)).toBeCloseTo(100, 6);
    expect(findEvent(analyses, 'g2:7')?.cause).toBe('walked_into_tactic');
    expect(findEvent(analyses, 'nope:1')).toBeUndefined();
  });
  it('groups openings by family and colour', () => {
    const { games, analyses } = threeGames();
    games.forEach((g) => (g.openingFamily = 'Vienna'));
    const rows = openingsTable(games, analyses, 'blitz');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ family: 'Vienna', color: 'white', games: 3, wins: 2, losses: 1 });
  });
});

describe('weekly', () => {
  it('names ISO weeks', () => {
    expect(weekIdOf(new Date(2026, 10, 16, 0, 0).getTime())).toBe('2026-W47');
    expect(weekIdOf(new Date(2026, 10, 22, 23, 59).getTime())).toBe('2026-W47');
    expect(weekIdOf(new Date(2027, 0, 1).getTime())).toBe('2026-W53');
  });
  it('groups by Monday weeks, newest first, and skips an empty week', () => {
    const times = [new Date(2026, 10, 16, 9).getTime(), new Date(2026, 10, 22, 21).getTime(), new Date(2026, 10, 30, 9).getTime()];
    const games = times.map((t, i) => game(`w${i}`, { playedAt: t }));
    const analyses: Record<string, GameAnalysis> = {};
    games.forEach((g) => (analyses[g.id] = analysis(g.id, {}, [])));
    const weeks = weeklyEvaluations(games, analyses, 'blitz');
    expect(weeks.map((w) => w.weekId)).toEqual(['2026-W49', '2026-W47']);
    expect(weeks.map((w) => w.games)).toEqual([1, 2]);
    expect(weeks[1].from).toBe(new Date(2026, 10, 16).getTime());
    expect(weeks[1].to).toBe(new Date(2026, 10, 23).getTime());
    expect(weeks[0].thin).toBe(true);
    expect(weeks[0].changes.length).toBeGreaterThan(0);
  });
});

describe('Progress page numbers', () => {
  it('pools part-of-game accuracy over moves, not over games', () => {
    const games = [game('a', { playedAt: T0 }), game('b', { playedAt: T0 + 3_600_000 })];
    const bMoves: Record<number, Partial<MoveRecord>> = {};
    for (let p = 1; p <= 19; p += 2) bMoves[p] = { phase: 'endgame', loss: 10, accuracy: 60 };
    const analyses = {
      // one endgame move at 100, and ten endgame moves at 60
      a: analysis('a', { 19: { phase: 'endgame', accuracy: 100 } }, [], {}, 'normal', { accuracyByPhase: { middlegame: 100, endgame: 100 } }),
      b: analysis('b', bMoves, [], {}, 'normal', { accuracyByPhase: { endgame: scaledAccuracy(60) } }),
    };
    const s = skill(computeMatrix(games, analyses, { speed: 'all', weighted: false }), 'endgame_accuracy');
    // 11 moves, each counted once: 30.45. Averaging the two games' numbers gave 62.15, as if one move weighed as much as ten.
    expect(s.value).toBeCloseTo(scaledAccuracy(700 / 11), 6);
    expect(s.moves).toBe(11);
    expect(s.n).toBe(2); // n still counts games
  });

  it("a week's rating runs from before its first game to after its last", () => {
    const games = [
      game('w0', { playedAt: T0 - 7 * 86_400_000, playerRating: 400 }),            // the week before
      game('w1', { playedAt: T0, playerRating: 410 }),
      game('w2', { playedAt: T0 + 3_600_000, playerRating: 420, plyCount: 6 }),     // too short to count, still rated
      game('r1', { playedAt: T0 + 7_200_000, speed: 'rapid', playerRating: 900 }),  // not analysed yet, still rated
    ];
    const analyses = { w0: analysis('w0', {}, []), w1: analysis('w1', {}, []) };
    const inWeek = (ws: ReturnType<typeof weeklyEvaluations>) => ws.find((w) => w.from <= T0 && T0 < w.to)!;
    const wk = inWeek(weeklyEvaluations(games, analyses, 'all'));
    // a saved rating is the one after its game: the week starts from the last game before it
    expect(wk.rating.blitz).toEqual({ start: 400, end: 420 });
    expect(wk.rating.rapid).toEqual({ start: 900, end: 900 });
    // the blitz view shows the blitz rating only
    expect(inWeek(weeklyEvaluations(games, analyses, 'blitz')).rating.rapid).toBeUndefined();
  });

  it('compares a part of the game between weeks only from 20 moves or more', () => {
    const one: Record<number, Partial<MoveRecord>> = { 19: { phase: 'endgame' } }; // one endgame move
    const ten: Record<number, Partial<MoveRecord>> = {};
    for (let p = 1; p <= 20; p++) ten[p] = { phase: 'endgame' }; // ten endgame moves of the player
    const games = [game('e0', { playedAt: T0 - 7 * 86_400_000 }), ...['e1', 'e2', 'e3'].map((id, i) => game(id, { playedAt: T0 + i * 3_600_000 }))];
    const analyses: Record<string, GameAnalysis> = {
      e0: analysis('e0', one, [], {}, 'normal', { accuracyByPhase: { middlegame: 100, endgame: 100 } }),
    };
    for (const id of ['e1', 'e2', 'e3']) analyses[id] = analysis(id, ten, [], {}, 'normal', { accuracyByPhase: { endgame: 100 } });
    const [latest] = weeklyEvaluations(games, analyses, 'all');
    expect(latest.games).toBe(3);
    // the week before had one endgame move: too few to compare with
    expect(latest.changes.find((c) => c.skillId === 'endgame_accuracy')).toBeUndefined();
  });

  it('counts Misses in the big picture, on a line of their own', () => {
    const analyses = { m1: analysis('m1', { 5: { loss: 30, label: 'miss' } }, []) };
    const h = computeMatrix([game('m1')], analyses, { speed: 'all', weighted: false }).headline;
    expect(h.mistakesPerGame.miss).toBe(1);
    expect(h.mistakesPerGame.blunder).toBe(0);
  });

  it('waits for the players faced until every game is counted with the current rules', () => {
    const side = { version: OPPONENT_VERSION, ledger: [], chances: [], threats: [], summary: summary() };
    const games = [game('p1'), game('p2', { playedAt: T0 + 3_600_000 })];
    const analyses = {
      p1: analysis('p1', {}, [], { eventsVersion: EVENTS_VERSION, specialVersion: SPECIAL_VERSION, opponent: side }),
      // its opponent side is current, but its own events still wait for the recount
      p2: analysis('p2', {}, [], { eventsVersion: EVENTS_VERSION - 1, specialVersion: SPECIAL_VERSION, opponent: side }),
    };
    expect(peersMatrix(games, analyses, 'all')).toMatchObject({ matrix: null, done: 1, total: 2 });
    analyses.p2.eventsVersion = EVENTS_VERSION;
    expect(peersMatrix(games, analyses, 'all').matrix).not.toBeNull();
  });

  it('counts every game of an opening, analysed or not; "After move 12" only from analysed ones', () => {
    const games = [
      game('o1', { openingFamily: 'Vienna' }),
      game('o2', { openingFamily: 'Vienna', playedAt: T0 + 3_600_000, result: 'loss' }), // not analysed yet
      game('o3', { openingFamily: 'Vienna', speed: 'bullet' }),                          // never counted
    ];
    const analyses = { o1: analysis('o1', {}, [], {}, 'normal', { winAtMove12: 62 }) };
    const rows = openingsTable(games, analyses, 'blitz');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ family: 'Vienna', games: 2, wins: 1, draws: 0, losses: 1, winAtMove12: 62, analysed: 1 });
  });

  it('leaves book moves out of the slips, as the game report does', () => {
    const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const book: Book = {
      names: [['C20', "King's Pawn Game"]],
      positions: { [fingerprint(positionKey(E4))]: -1, [fingerprint(positionKey(E5))]: 0 },
    };
    const games = [game('k1')];
    // the player's first move is a book move marked as a slip; their second move, out of the book, is a slip too
    const analyses = { k1: analysis('k1', { 1: { loss: 6, fenAfter: E4 }, 2: { fenAfter: E5 }, 3: { loss: 6 } }, []) };
    expect(computeMatrix(games, analyses, { speed: 'all', weighted: false }).headline.mistakesPerGame.inaccuracy).toBe(2);
    expect(computeMatrix(games, analyses, { speed: 'all', weighted: false, book }).headline.mistakesPerGame.inaccuracy).toBe(1);
    expect(weeklyEvaluations(games, analyses, 'all', book)[0].matrix.headline.mistakesPerGame.inaccuracy).toBe(1);
  });

  it('leaves the opponents\' book moves out of their slips too, so both sides are measured alike (review finding 5)', () => {
    const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const book: Book = {
      names: [['C20', "King's Pawn Game"]],
      positions: { [fingerprint(positionKey(E4))]: -1, [fingerprint(positionKey(E5))]: 0 },
    };
    const side = { version: OPPONENT_VERSION, ledger: [], chances: [], threats: [], summary: summary() };
    // the opponent's first move (ply 2) is a book move marked as a slip; their next one (ply 4) is a slip out of the book
    const analyses = {
      o1: analysis('o1', { 1: { fenAfter: E4 }, 2: { loss: 6, fenAfter: E5 }, 4: { loss: 6 } }, [],
        { eventsVersion: EVENTS_VERSION, specialVersion: SPECIAL_VERSION, opponent: side }),
    };
    expect(peersMatrix([game('o1')], analyses, 'all').matrix!.headline.mistakesPerGame.inaccuracy).toBe(2);
    expect(peersMatrix([game('o1')], analyses, 'all', book).matrix!.headline.mistakesPerGame.inaccuracy).toBe(1);
  });

  it('leaves a game with no countable move out of the accuracy average', () => {
    const none: Record<number, Partial<MoveRecord>> = {};
    for (let p = 1; p <= 19; p += 2) none[p] = { loss: NaN }; // no move of the player has a usable score
    const games = [game('s1'), game('s2', { playedAt: T0 + 3_600_000 })];
    const analyses = {
      s1: analysis('s1', {}, [], {}, 'normal', { accuracy: 84 }),
      s2: analysis('s2', none, [], {}, 'normal', { accuracy: 0 }),
    };
    const m = computeMatrix(games, analyses, { speed: 'all', weighted: false });
    expect(m.headline.games).toBe(2);
    expect(m.headline.accuracy).toBeCloseTo(84, 6);
    // "Your usual game accuracy" (steady play) leaves it out too
    expect(skill(m, 'steady_play').breakdown?.[0]).toMatchObject({ value: 84, n: 1 });
  });
});
