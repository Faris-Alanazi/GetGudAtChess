import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, GameSummary, LedgerEvent, MoveLabel, MoveRecord, SpotId } from '../contracts/types';
import { EVENTS_VERSION } from '../core/events';
import { randomFrom } from './chance';
import { MAIN } from './compare';
import { gameParts } from './gameParts';
import { computeMatrix } from './matrix';
import { MONTHS_SHOWN, monthIdOf, monthlyTable, mostPlayed, type MonthRow, type MonthTable } from './monthly';

// ---------- fixtures ----------

const NOW = new Date(2026, 11, 20, 12, 0).getTime(); // 20 Dec 2026, local noon
const at = (month: number, day: number) => new Date(2026, month, day, 12, 0).getTime(); // month: 0 = January

function game(id: string, playedAt: number, o: Partial<GameRecord> = {}): GameRecord {
  return {
    id, source: 'chesscom', pgn: '', playedAt, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3,
    speed: 'blitz', rated: true, playerColor: 'white', playerName: 'me', opponentName: 'them',
    result: 'win', termination: 'resignation', plyCount: 20, ...o,
  };
}

function move(ply: number, label: MoveLabel = 'best'): MoveRecord {
  return {
    ply, moveNumber: Math.ceil(ply / 2), color: ply % 2 ? 'white' : 'black', isPlayer: ply % 2 === 1,
    san: 'e4', uci: 'e2e4', fenBefore: '', fenAfter: '', winBefore: 50, winAfter: 50, loss: 0,
    accuracy: 90, label, whiteWinAfter: 50, phase: 'middlegame', clockState: 'normal', decided: false, timeSpent: 5,
  };
}

const summary = (accuracy: number): GameSummary => ({
  accuracy, accuracyByPhase: {}, playerMoves: 10, movesByPhase: {}, developedBy10: 3, castledByMove: 8,
  earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false, clockAtMove: {},
  maxWin: 60, minWin: 40, reachedWinning: false, reachedLosing: false,
  mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: false,
  stalemateWhileWinning: false,
});

/** A saved analysis: `blunders` of the player's moves marked as blunders, and one costly move per weak spot given. */
function analysis(g: GameRecord, o: { blunders?: number; spots?: SpotId[]; accuracy?: number } = {}): GameAnalysis {
  const moves = Array.from({ length: 20 }, (_, i) => move(i + 1));
  for (let k = 0; k < (o.blunders ?? 0); k++) moves[2 * k].label = 'blunder';
  const ledger = (o.spots ?? []).map((spot, i) => ({
    id: `${g.id}:${i + 1}`, gameId: g.id, ply: 2 * i + 1, playedAt: g.playedAt, speed: g.speed, cause: 'hung_piece',
    spot, tags: [], phase: 'middlegame', clockState: 'normal', cost: 20, fenBefore: '', playedSan: 'e4', playedUci: 'e2e4',
  })) as LedgerEvent[];
  return {
    id: g.id, gameId: g.id, budgetVersion: 'x', analysedAt: g.playedAt, status: 'complete', moves, ledger,
    chances: [], threats: [], summary: summary(o.accuracy ?? 80), eventsVersion: EVENTS_VERSION,
  } as GameAnalysis;
}

interface Data { games: GameRecord[]; analyses: Record<string, GameAnalysis> }
const empty = (): Data => ({ games: [], analyses: {} });

/** n analysed games in one month, all alike. */
function addMonth(d: Data, month: number, n: number, o: { blunders?: number; spots?: SpotId[]; game?: Partial<GameRecord> } = {}): Data {
  for (let i = 0; i < n; i++) {
    const g = game(`m${month}-${d.games.length}`, at(month, 1 + i), o.game);
    d.games.push(g);
    d.analyses[g.id] = analysis(g, o);
  }
  return d;
}

const row = (t: MonthTable, id: string) => t.rows.find((r) => r.id === id);
const values = (r: MonthRow | undefined) => r?.cells.map((c) => (c.value === null ? null : Math.round(c.value * 100) / 100));
const trends = (r: MonthRow | undefined) => r?.cells.map((c) => c.trend);

// ---------- the months ----------

describe('monthlyTable: the months', () => {
  it('shows the last six calendar months, oldest first, ending with this month', () => {
    const t = monthlyTable([], {}, 'blitz', NOW);
    expect(MONTHS_SHOWN).toBe(6);
    expect(t.months.map((m) => m.id)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(monthIdOf(at(0, 31))).toBe('2026-01');
  });

  it('counts the analysed games of each month; a month under 5 games is "few"', () => {
    const d = addMonth(addMonth(empty(), 10, 6), 11, 3);
    const unanalysed = game('raw', at(11, 10));
    const bullet = game('bullet', at(11, 11), { speed: 'bullet' });
    const old = game('old', at(2, 5));
    d.games.push(unanalysed, bullet, old);
    d.analyses.bullet = analysis(bullet);
    d.analyses.old = analysis(old);
    const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    expect(t.months.map((m) => m.games)).toEqual([0, 0, 0, 0, 6, 3]);
    expect(t.months.map((m) => m.few)).toEqual([true, true, true, true, false, true]);
  });

  it('keeps to the chosen speed', () => {
    const d = addMonth(addMonth(empty(), 11, 5), 11, 4, { game: { speed: 'rapid' } });
    expect(monthlyTable(d.games, d.analyses, 'rapid', NOW).months[5].games).toBe(4);
    expect(monthlyTable(d.games, d.analyses, 'blitz', NOW).months[5].games).toBe(5);
  });
});

// ---------- the totals ----------

describe('monthlyTable: the totals of a month', () => {
  it('score: wins count 1 and draws a half, out of 100', () => {
    const d = empty();
    addMonth(d, 11, 2, { game: { result: 'win' } });
    addMonth(d, 11, 1, { game: { result: 'draw' } });
    addMonth(d, 11, 1, { game: { result: 'loss' } });
    expect(values(row(monthlyTable(d.games, d.analyses, 'blitz', NOW), 'score'))?.[5]).toBe(62.5);
  });

  it('blunders a game', () => {
    const d = empty();
    addMonth(d, 11, 2, { blunders: 3 });
    addMonth(d, 11, 2, { blunders: 0 });
    expect(values(row(monthlyTable(d.games, d.analyses, 'blitz', NOW), 'blunders'))?.[5]).toBe(1.5);
  });

  it('accuracy is the mean of the games', () => {
    const d = empty();
    for (const [i, acc] of [70, 80, 90].entries()) {
      const g = game(`a${i}`, at(11, 2 + i));
      d.games.push(g);
      d.analyses[g.id] = analysis(g, { accuracy: acc });
    }
    expect(values(row(monthlyTable(d.games, d.analyses, 'blitz', NOW), 'accuracy'))?.[5]).toBe(80);
  });

  it('a weak spot: times a game, 0 in a month with games and none of it; a spot never seen has no row', () => {
    const d = empty();
    addMonth(d, 10, 5);
    addMonth(d, 11, 4, { spots: ['safe.into_take'] });
    addMonth(d, 11, 4);
    const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    expect(values(row(t, 'spot:safe.into_take'))).toEqual([null, null, null, null, 0, 0.5]);
    expect(row(t, 'spot:safe.fork')).toBeUndefined();
  });

  it('rating: the rating after the last rated game of the month, analysed or not; only the speed asked for', () => {
    const d = empty();
    d.games.push(
      game('r1', at(10, 3), { playerRating: 400 }),
      game('r2', at(10, 20), { playerRating: 420 }),
      game('r3', at(11, 5), { playerRating: 450, rated: false }),
      game('r4', at(11, 6), { playerRating: 440 }),
      game('r5', at(11, 7), { speed: 'rapid', playerRating: 600 }),
    );
    const blitz = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    expect(values(row(blitz, 'rating:blitz'))).toEqual([null, null, null, null, 420, 440]);
    expect(row(blitz, 'rating:rapid')).toBeUndefined();
    expect(values(row(monthlyTable(d.games, d.analyses, 'rapid', NOW), 'rating:rapid'))).toEqual([null, null, null, null, null, 600]);
  });

  it('a row with no value in any month is left out', () => {
    const t = monthlyTable([], {}, 'blitz', NOW);
    expect(t.rows).toEqual([]);
  });
});

// ---------- better or worse: only when it is more than luck ----------

/** How a made-up player plays: how often a move is a blunder, how often a threat is seen, and so on. */
interface Skill { blunder: number; seen: number; winning: number; slow: number; base?: number; inc?: number }
const USUAL: Skill = { blunder: 0.1, seen: 0.7, winning: 0.5, slow: 0.6 };

/**
 * A made-up season: `perMonth` games in each of the last months, about three on a playing day, with everything the table
 * measures left to chance around the player's skill in that month.
 */
function season(rnd: () => number, months: number[], perMonth: number, skill: (month: number) => Skill = () => USUAL): Data {
  const d = empty();
  const yes = (p: number) => rnd() < p;
  for (const month of months) {
    const s = skill(month);
    for (let i = 0; i < perMonth; i++) {
      const r = rnd();
      const g = game(`s${month}-${i}`, at(month, 1 + Math.floor(i / 3) * 2) + (i % 3) * 1_800_000, {
        result: r < 0.45 ? 'win' : r < 0.55 ? 'draw' : 'loss', termination: yes(0.2) ? 'timeout' : 'resignation', plyCount: 60,
        baseSeconds: s.base ?? 300, incrementSeconds: s.inc ?? 3,
      });
      const a = analysis(g, { accuracy: 60 + 30 * rnd() });
      a.moves = Array.from({ length: 60 }, (_, k) => {
        const m = move(k + 1, m0(k));
        m.phase = k < 20 ? 'opening' : k < 46 ? 'middlegame' : 'endgame';
        m.loss = m.label === 'blunder' ? 25 : m.label === 'mistake' ? 12 : 1;
        m.accuracy = m.loss > 10 ? 40 : 80 + 20 * rnd();
        m.timeSpent = yes(s.slow) ? 8 : 2;
        m.clockState = k > 50 && yes(0.4) ? 'low' : 'normal';
        m.bestIsForcing = yes(0.4);
        return m;
      });
      function m0(k: number): MoveLabel { return k % 2 ? 'best' : yes(s.blunder) ? 'blunder' : yes(0.08) ? 'mistake' : 'best'; }
      const costly = a.moves.filter((m) => m.isPlayer && m.loss > 10);
      const SPOTS: SpotId[] = ['safe.into_take', 'safe.fork', 'threat.ignored', 'chance.fork', 'chance.free_piece', 'better.calm'];
      a.ledger = costly.map((m) => ({
        id: `${g.id}:${m.ply}`, gameId: g.id, ply: m.ply, playedAt: g.playedAt, speed: g.speed, cause: yes(0.7) ? 'hung_piece' : 'quiet_mistake',
        spot: SPOTS[Math.floor(rnd() * SPOTS.length)], tags: [], phase: m.phase, clockState: 'normal', cost: m.loss, fenBefore: '', playedSan: 'e4',
        playedUci: 'e2e4', followedByAnother: yes(0.4),
      })) as LedgerEvent[];
      a.threats = Array.from({ length: 6 }, (_, k) => ({ ply: 2 * k + 1, handled: yes(s.seen), clockState: 'normal' })) as GameAnalysis['threats'];
      a.chances = Array.from({ length: 4 }, (_, k) => ({ ply: 2 * k + 9, kind: k ? 'punish' : 'winning_shot', found: yes(0.6), tags: ['fork'], clockState: 'normal' })) as unknown as GameAnalysis['chances'];
      Object.assign(a.summary, {
        winAtMove12: 100 * rnd(), reachedWinning: yes(s.winning), reachedLosing: yes(0.5), lowClock: yes(0.3), endgameReached: true,
        endgameEntryWin: 100 * rnd(), firstBigMistakeBy: yes(0.5) ? 'player' : 'opponent', clockAtMove: { m10: 250, m20: 100 + 100 * rnd(), m30: 60 },
        mateChances: { in1: [yes(0.8) ? 1 : 0, 1], in2: [0, 0], in3: [0, 0] },
      });
      d.games.push(g);
      d.analyses[g.id] = a;
    }
  }
  return d;
}

/** The same games with their dates dealt out again: nothing can have changed any more. */
function shuffled(rnd: () => number, d: Data): Data {
  const dates = d.games.map((g) => g.playedAt);
  for (let i = dates.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [dates[i], dates[j]] = [dates[j], dates[i]];
  }
  return { games: d.games.map((g, i) => ({ ...g, playedAt: dates[i] })), analyses: d.analyses };
}

describe('the chance test: shuffled games, so nothing can have changed', () => {
  const rnd = randomFrom(20);
  const d = season(rnd, [8, 9, 10, 11], 45);
  let boxes = 0, arrows = 0, lists = 0, speaking = 0;
  const months = 60;
  for (let k = 0; k < months; k++) {
    const s = shuffled(rnd, d);
    const t = monthlyTable(s.games, s.analyses, 'blitz', NOW);
    for (const r of t.rows) {
      if (r.higherIsBetter === null) continue;
      for (let i = 1; i < 6; i++) {
        if (r.cells[i].value === null || r.cells[i - 1].value === null) continue;
        boxes++;
        if (r.cells[i].trend) arrows++;
      }
    }
    if (t.summary) {
      lists++;
      if (t.summary.main.some((x) => x.verdict)) speaking++;
    }
  }
  it('at most 1 box in 20 gets an arrow (the aim is 1 in 100)', () => {
    expect(boxes).toBeGreaterThan(5000);
    expect(arrows / boxes).toBeLessThanOrEqual(0.05);
    expect(arrows / boxes).toBeLessThanOrEqual(0.02);
  });
  it('the summary says nothing in about 9 months out of 10', () => {
    expect(lists).toBe(months);
    expect(speaking / lists).toBeLessThanOrEqual(0.17);
  });
});

describe('a real change is said', () => {
  const better = (month: number): Skill => (month === 11 ? { ...USUAL, blunder: 0.03, seen: 0.95 } : USUAL);
  it('far fewer blunders and more threats seen: an arrow, and the summary names both', () => {
    const d = season(randomFrom(1), [9, 10, 11], 45, better);
    const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    expect(trends(row(t, 'blunders'))?.[5]).toBe('better');
    expect(trends(row(t, 'blunders'))?.[4]).toBeNull();
    expect(t.summary?.main.filter((x) => x.verdict).map((x) => [x.id, x.verdict])).toEqual(
      expect.arrayContaining([['blunders', 'better'], ['threats', 'better']]),
    );
    expect(t.summary?.main.find((x) => x.id === 'score')?.verdict).toBeNull();
  });
  it('but not when he had more time to think: the clock alone could have made it', () => {
    const d = season(randomFrom(1), [9, 10, 11], 45, (m) => ({ ...better(m), ...(m === 11 ? { base: 600, inc: 5 } : {}) }));
    const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    expect(trends(row(t, 'blunders'))?.[5]).toBeNull();
    expect(t.summary?.main.every((x) => x.verdict !== 'better')).toBe(true);
    expect(t.summary?.clock).toEqual({ change: 'more', before: '5+3', after: '10+5' });
  });
  it('and with less time it counts all the more', () => {
    const d = season(randomFrom(1), [9, 10, 11], 45, (m) => ({ ...better(m), ...(m === 11 ? { base: 180, inc: 0 } : {}) }));
    expect(trends(row(monthlyTable(d.games, d.analyses, 'blitz', NOW), 'blunders'))?.[5]).toBe('better');
  });
  it('a rating that climbs far more than its steps can by luck', () => {
    const climb = (perGame: number) => {
      const d = empty();
      let r = 500;
      for (const month of [9, 10, 11]) {
        for (let i = 0; i < 20; i++) {
          r += (i % 2 ? 8 : -8) + (month === 11 ? perGame : 0);
          d.games.push(game(`c${month}-${i}`, at(month, 1 + i), { playerRating: r }));
        }
      }
      return monthlyTable(d.games, d.analyses, 'blitz', NOW);
    };
    // no analysed game: the months are "few games", so nothing is compared
    expect(trends(row(climb(8), 'rating:blitz'))).toEqual([null, null, null, null, null, null]);
    const withAnalyses = (perGame: number) => {
      const d = season(randomFrom(2), [9, 10, 11], 21);
      let r = 500;
      d.games.sort((a, b) => a.playedAt - b.playedAt).forEach((g, i) => {
        r += (i % 2 ? 8 : -8) + (new Date(g.playedAt).getMonth() === 11 ? perGame : 0);
        g.playerRating = r;
      });
      return trends(row(monthlyTable(d.games, d.analyses, 'blitz', NOW), 'rating:blitz'))?.[5];
    };
    expect(withAnalyses(8)).toBe('better');
    expect(withAnalyses(-8)).toBe('worse');
    expect(withAnalyses(1)).toBeNull();
  });
});

describe('what is never compared', () => {
  it('a month with few games, and the number of games itself', () => {
    const d = season(randomFrom(3), [9, 11], 30, (m) => (m === 11 ? { ...USUAL, blunder: 0 } : { ...USUAL, blunder: 0.3 }));
    const few = season(randomFrom(4), [10], 3);
    const t = monthlyTable([...d.games, ...few.games], { ...d.analyses, ...few.analyses }, 'blitz', NOW);
    expect(t.months.map((m) => m.few)).toEqual([true, true, true, false, true, false]);
    expect(trends(row(t, 'blunders'))).toEqual([null, null, null, null, null, null]);
    expect(trends(row(t, 'games'))).toEqual([null, null, null, null, null, null]);
    // the summary goes past the month with few games
    expect(t.summary?.baseMonths).toBe(1);
    expect(t.summary?.main.find((x) => x.id === 'blunders')?.verdict).toBe('better');
  });
  it('in the first days of a month the summary is still about the month before', () => {
    const d = season(randomFrom(5), [9, 10], 30);
    const start = season(randomFrom(6), [11], 6);
    const t = monthlyTable([...d.games, ...start.games], { ...d.analyses, ...start.analyses }, 'blitz', NOW);
    expect(t.summary?.month.id).toBe('2026-11');
  });
  it('nothing to compare with, no summary', () => {
    const d = season(randomFrom(7), [11], 30);
    expect(monthlyTable(d.games, d.analyses, 'blitz', NOW).summary).toBeNull();
    expect(monthlyTable([], {}, 'blitz', NOW).summary).toBeNull();
  });
});

describe('gameParts: the pieces add up to the numbers on the page', () => {
  it('every row that can be compared is the sum of its pieces over the sum of their weights', () => {
    const d = season(randomFrom(8), [11], 30);
    const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
    const parts = d.games.map((g) => gameParts(g, d.analyses[g.id]));
    const skills = computeMatrix(d.games, d.analyses, { speed: 'blitz', weighted: false }).umbrellas.flatMap((u) => u.skills);
    let checked = 0;
    for (const r of t.rows) {
      const has = parts.map((p) => p.get(r.id)).filter((p) => p !== undefined);
      if (!has.length || r.id.endsWith('_accuracy')) continue;
      const v = has.reduce((s, p) => s + p[0], 0) / has.reduce((s, p) => s + p[1], 0);
      // a piece counts the good ones; some numbers on the page count the others
      const shown = r.cells[5].value as number;
      expect(v, r.id).toBeCloseTo(MAIN.find((m) => m.part === r.id)?.flip ? 100 - shown : shown, 6);
      checked++;
    }
    expect(checked).toBeGreaterThan(25);
    // the accuracy of a part of the game is a curve over its pieces: more there is more here
    expect(skills.find((s) => s.id === 'middlegame_accuracy')?.value).toBeGreaterThan(0);
  });
});

describe('gameParts: counted once', () => {
  const g = game('one', at(11, 3)), a = analysis(g, { blunders: 2 }), book = null;
  it('the same game, analysis and book give what was counted before', () => {
    expect(gameParts(g, a, book)).toBe(gameParts(g, a, book));
  });
  it('another analysis, another game or another book is counted anew', () => {
    const before = gameParts(g, a, book);
    expect(gameParts(g, { ...a, moves: [] }, book).get('blunders')).toEqual([0, 1]);
    expect(gameParts({ ...g, result: 'loss' }, a, book).get('score')).toEqual([0, 1]);
    expect(gameParts(g, a, undefined)).not.toBe(before);
    expect(gameParts(g, a, book)).toEqual(before);
  });
});

describe('mostPlayed', () => {
  const list = (speed: 'blitz' | 'rapid' | 'bullet', n: number, day: number) => Array.from({ length: n }, (_, i) => game(`${speed}${day}-${i}`, at(10, day) + i, { speed }));
  it('is the speed of most of his latest 50 counted games', () => {
    expect(mostPlayed([...list('rapid', 80, 1), ...list('blitz', 30, 20)])).toBe('blitz');
    expect(mostPlayed([...list('rapid', 80, 1), ...list('blitz', 20, 20)])).toBe('rapid');
  });
  it('looks past bullet, and begins with rapid when it cannot tell', () => {
    expect(mostPlayed([...list('blitz', 5, 1), ...list('bullet', 60, 20)])).toBe('blitz');
    expect(mostPlayed([])).toBe('rapid');
  });
});

it('the table and the summary above it give a number the same name, the same direction and the same value', () => {
  const d = season(randomFrom(8), [9, 10, 11], 30);
  const t = monthlyTable(d.games, d.analyses, 'blitz', NOW);
  expect(t.summary!.main).toHaveLength(MAIN.length);
  for (const x of t.summary!.main) {
    const r = row(t, MAIN.find((m) => m.id === x.id)!.part)!;
    expect(r.group === 'mistakes' ? `${r.name} a game` : r.name).toBe(x.name);
    expect([r.unit, r.higherIsBetter], x.name).toEqual([x.unit, x.higherIsBetter]);
    expect(r.cells[5].value, x.name).toBeCloseTo(x.to, 6);
  }
});
