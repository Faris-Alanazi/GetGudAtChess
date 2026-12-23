// The whole player file: its parts in their order, never too long, and the numbers of the pages in it. Each part has tests of its
// own (file/*.test.ts). Made-up players only.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, Mission, MoveRecord } from '../../src/contracts/types';
import { EVENTS_VERSION } from '../../src/core/events';
import { lossHeadline, lossReport, monthsBack } from '../../src/eval';
import { MISSION_HABIT, missionReason } from '../../src/eval/mission';
import { myParts } from '../../src/eval/parts';
import { fitted } from './file/parts';
import { madeUpPlayer } from './madeUp';
import { FILE_MOST, playerFileFrom, type PlayerData } from './playerFile';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12).getTime();
const NOBODY: PlayerData = {
  games: [], analyses: {}, book: null, now: NOW, settings: { username: 'someone' }, missions: [],
  days: [], doses: [], answers: [], runs: [], looks: [], drills: [], drillChecks: [], wins: [], winChecks: [], lessons: [], progress: {}, talks: [], notes: [],
};
const fileFrom = (over: Partial<PlayerData> = {}) => playerFileFrom({ ...NOBODY, ...over });
const titles = (text: string) => text.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3));
const section = (text: string, title: string) => text.split(/^## /m).find((s) => s.startsWith(title));
const note = { id: 'n1', createdAt: NOW - DAY, status: 'active' as const, topic: 'Piece safety', text: 'Counts attackers before moving.', gameId: 'g1', ply: 7 };

describe('the player file', () => {
  it('begins with who they are and why they lose, and ends with the long list of numbers', () => {
    const mission: Mission = { id: '2027-W10', from: NOW - 2 * DAY, to: NOW + 3 * DAY, kind: 'unsafe', targets: { rapid: { target: 5, usual: 5.6 } }, why: { n: 5, of: 12 } };
    const text = fileFrom({
      ...madeUpPlayer(NOW, 30, () => ({ openingFamily: 'Italian Game' })), missions: [mission], notes: [note], days: [{ id: '2027-03-10', ms: 60_000, parts: { mix: 60_000 }, done: [] }],
      answers: [{ id: 'a1', at: NOW - DAY, mode: 'today', kind: 'puzzle', itemId: 'li:1', ok: true, ms: 4000, rating: 1000 }],
      lessons: [{ id: 'g1', gameId: 'g1', at: NOW - DAY, style: 'straight', done: true, runs: [{ ply: 7, kind: 'allowed' as never, found: 'first', tries: 1, hint: false }] }],
    });
    expect(titles(text).map((t) => t.split(/ \(|\?/)[0])).toEqual([
      'The player', 'Why the player loses', "The player's mission", 'How good is each part of their game', "Today's 30 minutes", 'What they train, and how it goes',
      'Their newest games', 'Lessons and talks so far', 'Your notes from earlier talks', 'How did their week go', 'The openings course', 'Opening results', 'Every number of the parts of their game',
    ]);
    expect(text).not.toMatch(/NaN|undefined|null|\[object/);
    expect(text.toLowerCase()).not.toContain('loose');
  });

  it('is never too long: whole parts are left out from the end, and it says which', () => {
    const notes = Array.from({ length: 20 }, (_, i) => ({ ...note, id: `n${i}`, text: 'They leave a piece without protection. '.repeat(7).trim() }));
    const text = fileFrom({ ...madeUpPlayer(NOW, 40, (i) => ({ opponentName: `a-rather-long-name-${i}` })), notes });
    const talks = Array.from({ length: 60 }, (_, i) => ({ ...note, id: `x${i}`, text: 'x'.repeat(290) }));
    const long = fileFrom({ ...madeUpPlayer(NOW, 40), notes: talks });
    expect(text.length).toBeLessThanOrEqual(FILE_MOST);
    expect(long.length).toBeLessThanOrEqual(FILE_MOST);
    expect(long.split('\n').at(-1)).toMatch(/^\(Left out here to keep this file short: .*Every number of the parts of their game/);
    expect(titles(long)[0]).toBe('The player');
  });

  it('a new player: only what can be said, and no list of things that are missing', () => {
    expect(titles(fileFrom())).toEqual(['The player', 'How good is each part of their game?', "Today's 30 minutes (the training day of 10 Mar 2027)"]);
    expect(fileFrom()).toContain('No analysed games yet.');
  });

  it('has every part of their game and every number of the Overview, with its verdict', () => {
    const player = madeUpPlayer(NOW, 40);
    const report = myParts(player.games, player.analyses, NOW, null);
    const numbers = section(fileFrom(player), 'Every number')!;
    for (const p of [...report.well, ...report.rest]) {
      const line = numbers.split('\n').find((l) => l.startsWith(`- ${p.name}: `))!;
      for (const n of [p.main, ...p.more]) expect(line, n.id).toContain(n.what);
      if (p.main.state === 'work') expect(line).toContain('Needs work');
    }
  });

  it('says so when no goal is set, and reads goals saved by an older version', () => {
    const player = madeUpPlayer(NOW, 3);
    expect(fileFrom(player)).toContain('The player has not set a rating goal.');
    expect(fileFrom({ ...player, settings: { username: 'someone', goalRating: 0, goalStart: 0, goalDate: 0, startRatings: { blitz: 0, rapid: 0 } } })).toContain('The player has not set a rating goal.');
    const old = { username: 'someone', goalRating: 1200, goalStart: NOW - 100 * DAY, goalDate: NOW + 100 * DAY, startRatings: { blitz: 600, rapid: 0 } };
    expect(fileFrom({ ...player, settings: old })).toMatch(/The player's goals: rapid 1200 by .+; blitz 1200 by .+\./);
  });

  it('gives each mode its own goal, and bullet too', () => {
    const goal = (rating: number) => ({ rating, start: NOW - 10 * DAY, date: NOW + 355 * DAY, from: 500 });
    expect(fileFrom({ settings: { username: 'someone', goals: { bullet: goal(700), blitz: goal(900) } } })).toMatch(/The player's goals: blitz 900 by .+; bullet 700 by .+\./);
  });
});

// ----- why the player loses, and the mission: the same numbers and sentences as on the Progress page -----

/** A lost game from the player's chance at each turn, then at the end; move 3 is the one with a kind. */
function lostGame(i: number, speed: 'blitz' | 'rapid', chances: number[], end: number, over: Partial<GameRecord> = {}): { game: GameRecord; analysis: GameAnalysis } {
  const id = `l${i}-${speed}`;
  const moves = chances.flatMap((w, k) => {
    const next = k + 1 < chances.length ? chances[k + 1] : end;
    const base = { moveNumber: k + 1, san: 'Qd2', uci: 'd1d2', fenBefore: '', fenAfter: '', phase: 'middlegame', loss: 0, accuracy: 80, clockState: 'normal', decided: false };
    return [
      { ...base, ply: 2 * k + 1, color: 'white', isPlayer: true, winBefore: w, winAfter: next, whiteWinAfter: next },
      { ...base, ply: 2 * k + 2, color: 'black', isPlayer: false, winBefore: 100 - next, winAfter: 100 - next, whiteWinAfter: next },
    ];
  }) as MoveRecord[];
  const game = {
    id, source: 'chesscom', pgn: '', playedAt: NOW - (i + 1) * DAY, timeControl: '300+3', baseSeconds: 300, incrementSeconds: 3, speed, rated: true,
    playerColor: 'white', playerName: 'someone', opponentName: 'them', playerRating: 700, result: 'loss', termination: 'checkmate', plyCount: 20, ...over,
  } as GameRecord;
  const ledger = [{
    id: `${id}:5`, gameId: id, ply: 5, playedAt: game.playedAt, speed, cause: 'hung_piece', spot: 'safe.fork', tags: [], phase: 'middlegame', clockState: 'normal', cost: 60,
    fenBefore: '', playedSan: 'e4', playedUci: 'e2e4',
  }];
  const summary = {
    accuracy: 80, accuracyByPhase: {}, playerMoves: 10, movesByPhase: {}, developedBy10: 3, castledByMove: 8, earlyQueenMoves: 0, samePieceTwice: 0, lowClock: false, panicClock: false,
    clockAtMove: {}, maxWin: 60, minWin: 40, reachedWinning: false, reachedLosing: false, mateChances: { in1: [0, 0], in2: [0, 0], in3: [0, 0] }, matesAllowed: 0, endgameReached: false, stalemateWhileWinning: false,
  };
  return { game, analysis: { id, gameId: id, status: 'complete', analysedAt: NOW, budgetVersion: 'x', moves, ledger, chances: [], threats: [], summary, eventsVersion: EVENTS_VERSION } as never };
}
function fileOf(list: { game: GameRecord; analysis: GameAnalysis }[], missions: Mission[] = []) {
  const games = list.map((x) => x.game);
  const analyses = Object.fromEntries(list.map((x) => [x.game.id, x.analysis]));
  return { games, analyses, text: fileFrom({ games, analyses, missions }) };
}

describe('why they lose, and the mission, in the whole file', () => {
  it('tells why the player loses, with the numbers and the sentence of the Progress page', () => {
    const { games, analyses, text } = fileOf([
      ...Array.from({ length: 7 }, (_, i) => lostGame(i, 'rapid', [50, 80, 85, 20, 10], 5)),            // was winning
      ...Array.from({ length: 4 }, (_, i) => lostGame(i, 'blitz', [50, 50, 55, 12, 10], 5)),            // one big mistake
      lostGame(9, 'blitz', [50, 52, 55, 56, 58], 60, { termination: 'timeout' }),
      lostGame(10, 'rapid', [50, 52, 52, 48, 45], 41, { termination: 'resignation' }),
      // older than 3 months: not in the page's numbers, so not here
      lostGame(120, 'rapid', [50, 80, 85, 20, 10], 5),
    ]);
    const s = section(text, 'Why the player loses')!;
    expect(s).toContain('the 13 lost blitz and rapid games of the last 3 months');
    expect(s).toContain(`"${lossHeadline(lossReport(games, analyses, { speed: 'all', from: monthsBack(NOW, 3) }))}"`);
    expect(s).toContain('was winning 7 (54%), one big mistake 4 (31%), small mistakes 1 (8%), out of time 1 (8%)');
    expect(s).toContain('Rapid, 8 lost: was winning 7, small mistakes 1.');
    expect(s).toContain('Blitz, 5 lost: one big mistake 4, out of time 1.');
    expect(s).toContain('The move that decided it (11 games): not safe 11 (100%).');
    expect(s).toContain('They gave up 1 game that was not lost.');
    expect(s).not.toMatch(/NaN|undefined/);
  });

  it('says nothing about reasons from a handful of lost games, and nothing at all without one', () => {
    const few = section(fileOf([lostGame(1, 'rapid', [50, 80, 85, 20, 10], 5)]).text, 'Why the player loses')!;
    expect(few).toContain('"1 lost game so far. That is too few to see a pattern."');
    expect(few).not.toContain('was winning');
    expect(fileOf([]).text).not.toContain('Why the player loses');
  });

  it('gives the mission as the page shows it, how it goes, and the one before', () => {
    const mission: Mission = {
      id: '2027-W10', from: NOW - 2 * DAY, to: NOW + 3 * DAY, kind: 'unsafe', targets: { rapid: { target: 5, usual: 5.6 }, blitz: { target: 4.5, usual: 5.4 } }, why: { n: 81, of: 137 },
    };
    const over: Mission = { id: '2027-W08', from: NOW - 20 * DAY, to: NOW - 13 * DAY, kind: 'clock', targets: { blitz: { target: 10, usual: 20 } }, why: { n: 5, of: 20 } };
    const { games, analyses, text } = fileOf([lostGame(1, 'rapid', [50, 80, 85, 20, 10], 5)], [mission, over]);
    const s = section(text, "The player's mission")!;
    expect(s).toContain(`Fewer unsafe moves. Their page says: "${missionReason(mission, games, analyses, NOW)} ${MISSION_HABIT.unsafe}"`);
    expect(s).toMatch(/Rapid: at most 5 unsafe moves in 100, usually 5\.6\. So far 1 game, [\d.]+: too few games to say\./);
    expect(s).toContain('Blitz: at most 4.5 unsafe moves in 100, usually 5.4. No games yet.');
    expect(s).toMatch(/^The one before \(.*\): .* Blitz: .*: no games\.$/m);
    // one the player has not seen yet is not made up here
    expect(fileOf([]).text).not.toContain("The player's mission");
  });
});

it('the frame leaves nothing out while it fits', () => {
  expect(fitted([{ title: 'A', lines: ['one'] }, { title: 'B', lines: [] }], 100)).toBe('## A\none');
});
