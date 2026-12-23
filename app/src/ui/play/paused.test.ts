import { describe, expect, it } from 'vitest';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { MoveFacts } from '../../coach/protocol';
import { parseGame } from '../../core';
import { countsForEvaluation } from '../../eval/matrix';
import { takeBackOf } from './takeBack';
import {
  RESIGNED_TEXT, clocksAt, gameRecordOf, lastPlayed, pausedGameOf, pausedRow, resignedRecord, restoreGame, runningOnOpen, setupOf,
  type GameSetup, type LiveGame, type PlayedMove,
} from './paused';
import type { PlyLog } from './takeBack';

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);

/** Plays `sans` from `startFen` the way the Play page records a game: each move with the mover's clock after it. */
function played(startFen: string, sans: string[], clockOf: (i: number) => number) {
  const c = new Chess(startFen);
  const first = (Number(startFen.split(' ')[5]) - 1) * 2 + (startFen.split(' ')[1] === 'w' ? 1 : 2);
  const moves: PlayedMove[] = [];
  const plyLog: PlyLog[] = [];
  sans.forEach((san, i) => {
    const before = c.fen();
    const by = c.turn() === 'w' ? 'white' : 'black';
    const m = c.move(san);
    plyLog.push({ by, fenBefore: before, clocksBefore: { white: 300_000 - i * 1000, black: 300_000 - i * 500 } });
    moves.push({ ply: first + i, san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: c.fen(), clock: clockOf(i) });
  });
  return { moves, plyLog, fen: c.fen() };
}

const NORMAL: GameSetup = { base: 300, inc: 3, playerColor: 'black', level: 4, startFen: DEFAULT_POSITION, withCoach: false };

function liveNormal(): LiveGame {
  const g = played(DEFAULT_POSITION, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], (i) => 300 - i);
  return {
    id: 'play-1000', startedAt: 1000, setup: NORMAL, moves: g.moves, plyLog: g.plyLog,
    clocks: { white: 291_400, black: 287_250 }, takebacks: 2, looksUsed: true, practiceId: 'practice-1000',
  };
}

/** What the file store does to a record: JSON there and back. */
const throughDisk = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const FACTS: MoveFacts = {
  ply: 6, san: 'Nc6', uci: 'b8c6', fenBefore: 'f', fenAfter: 'g', winBefore: 50, winAfter: 30, loss: 20,
  bestUci: 'g8f6', bestSan: 'Nf6', decided: false, special: null, theme: 'hung_piece', punishUci: 'f3e5', punishSan: 'Nxe5',
};

describe('a paused game: saved, then opened again exactly as it was', () => {
  it('a normal game: the position, the moves, both clocks, whose turn, the level, the side, the time and the help used', () => {
    const live = liveNormal();
    const p = throughDisk(pausedGameOf(live, NOW));
    expect(p).toMatchObject({
      id: 'play-1000', startedAt: 1000, updatedAt: NOW, mode: 'normal', base: 300, inc: 3, playerColor: 'black', level: 4,
      startFen: DEFAULT_POSITION, takebacks: 2, looksUsed: true, practiceId: 'practice-1000', clocks: { white: 291_400, black: 287_250 },
    });
    const r = restoreGame(p)!;
    expect(r.setup).toEqual(NORMAL);
    expect(r.moves).toEqual(live.moves);
    expect(r.plyLog).toEqual(live.plyLog);
    expect(r.fen).toBe(live.moves[4].fen);
    expect(r.clocks).toEqual({ white: 291_400, black: 287_250 });
    expect(r.running).toBe('black'); // Black (the player) is to move: his clock starts again
    expect(r).toMatchObject({ takebacks: 2, looksUsed: true, practiceId: 'practice-1000', net: null, looksStop: null, checkPending: false });
  });

  it('a take-back after opening it puts back the clocks from before the move, as it would have before leaving', () => {
    const live = liveNormal();
    const r = restoreGame(throughDisk(pausedGameOf(live, NOW)))!;
    expect(takeBackOf(r.plyLog, 'black')).toEqual(takeBackOf(live.plyLog, 'black'));
  });

  it('a game from a set-up position keeps its position and its move numbers', () => {
    const start = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 30';
    const g = played(start, ['Kd7', 'e4', 'Kd6'], () => 0);
    const live: LiveGame = { ...liveNormal(), setup: { ...NORMAL, startFen: start, playerColor: 'white' }, moves: g.moves, plyLog: g.plyLog };
    const r = restoreGame(throughDisk(pausedGameOf(live, NOW)))!;
    expect(r.setup.startFen).toBe(start);
    expect(r.moves.map((m) => m.ply)).toEqual([60, 61, 62]);
    expect(r.fen).toBe(g.fen);
  });

  it('a game with the coach: its memory, the stops so far and the open stop come back', () => {
    const net = { mem: { retry: { fenBefore: 'f', tries: 1, question: 'their_move' as const } }, stops: [{ fenBefore: 'f', question: 'their_move' as const, fixed: false }], stop: { question: 'their_move' as const, facts: FACTS }, answer: null };
    const live: LiveGame = { ...liveNormal(), setup: { ...NORMAL, base: 0, inc: 0, withCoach: true }, clocks: { white: 0, black: 0 }, net };
    const p = throughDisk(pausedGameOf(live, NOW));
    expect(p.mode).toBe('safety');
    const r = restoreGame(p)!;
    expect(r.setup.withCoach).toBe(true);
    expect(r.net).toEqual(net);
  });

  it('the colours\' card that was open comes back, and the bot\'s clock stays stopped while it is open', () => {
    const g = played(DEFAULT_POSITION, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'], (i) => 300 - i);
    const looksStop = { fen: g.fen, marks: [{ tone: 'ring' as const, square: 'd4', by: 'f3', gain: 3, text: 'x' }] };
    // the player has Black and has just played Nd4: the card is open and the bot (White) waits
    const live: LiveGame = { ...liveNormal(), moves: g.moves, plyLog: g.plyLog, looksStop };
    const r = restoreGame(throughDisk(pausedGameOf(live, NOW)))!;
    expect(r.looksStop).toEqual(looksStop);
    expect(r.running).toBeNull();
  });

  it('a move that was still being checked is checked again, with the time the player took over it', () => {
    const r = restoreGame(throughDisk(pausedGameOf({ ...liveNormal(), checkPending: true, thinkMs: 12_345.6 }, NOW)))!;
    expect(r.checkPending).toBe(true);
    expect(r.thinkMs).toBe(12_346);
    // no check on its way: no thinking time is kept
    const p = pausedGameOf({ ...liveNormal(), thinkMs: 5000 }, NOW);
    expect(p.thinkMs).toBeUndefined();
    expect(restoreGame(p)!.thinkMs).toBe(0);
  });

  it('a broken record (a move that no longer plays) does not open', () => {
    const p = pausedGameOf(liveNormal(), NOW);
    p.moves[2] = { ...p.moves[2], san: 'Ke4', uci: 'e1e4' };
    expect(restoreGame(p)).toBeNull();
  });

  it('setupOf gives the game\'s setup back from the saved game', () => {
    expect(setupOf(pausedGameOf(liveNormal(), NOW))).toEqual(NORMAL);
  });
});

describe('the clocks when a game is left', () => {
  it('the clock that is running has the time used taken off; the other stays as it was', () => {
    expect(clocksAt({ white: 300_000, black: 280_000, running: 'white', since: 1_000 }, 5_500)).toEqual({ white: 295_500, black: 280_000 });
  });

  it('no clock running (the game is over, or the bot waits for the colours\' card): both stay', () => {
    expect(clocksAt({ white: 300_000, black: 280_000, running: null, since: 1_000 }, 99_000)).toEqual({ white: 300_000, black: 280_000 });
  });

  it('never below zero', () => {
    expect(clocksAt({ white: 2_000, black: 280_000, running: 'white', since: 0 }, 9_000).white).toBe(0);
  });
});

describe('finishing a game: the record saved in My games', () => {
  const ending = { result: 'win' as const, termination: 'checkmate' as const, pgnResult: '0-1' as const, text: 'Checkmate. You win.', endedAt: 5_000_000 };

  it('a normal game: a bot game of its level, with its moves, clocks, speed and result', () => {
    const live = liveNormal();
    const g = gameRecordOf({ setup: NORMAL, moves: live.moves, takebacks: 0, looksUsed: false }, ending, 'me');
    expect(g).toMatchObject({
      id: 'app-5000000', source: 'app', appMode: 'bot', botLevel: 4, playedAt: 5_000_000, timeControl: '300+3', baseSeconds: 300,
      incrementSeconds: 3, speed: 'blitz', rated: false, playerColor: 'black', playerName: 'me', opponentName: 'Bot level 4',
      result: 'win', termination: 'checkmate', plyCount: 5,
    });
    expect(g.coached).toBeUndefined();
    const parsed = parseGame(g.pgn);
    expect(parsed.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(parsed.moves.map((m) => m.clock)).toEqual([300, 299, 298, 297, 296]);
    expect(parsed.headers.Result).toBe('0-1');
    expect(countsForEvaluation({ ...g, plyCount: 40 })).toBe(true);
  });

  it('a game with help (a take-back, the colours, the coach) is kept out of Progress', () => {
    const live = liveNormal();
    const base = { setup: NORMAL, moves: live.moves };
    expect(gameRecordOf({ ...base, takebacks: 1, looksUsed: false }, ending, 'me').coached).toBe(true);
    expect(gameRecordOf({ ...base, takebacks: 0, looksUsed: true }, ending, 'me').coached).toBe(true);
    const withCoach = gameRecordOf({ ...base, setup: { ...NORMAL, base: 0, inc: 0, withCoach: true }, takebacks: 0, looksUsed: false }, ending, 'me');
    expect(withCoach).toMatchObject({ coached: true, appMode: 'coach', timeControl: '-', speed: 'rapid' });
    expect(countsForEvaluation({ ...withCoach, plyCount: 40 })).toBe(false);
  });

  it('a game without a clock keeps no clock times in its record', () => {
    const live = liveNormal();
    const g = gameRecordOf({ setup: { ...NORMAL, base: 0, inc: 0, withCoach: true }, moves: live.moves, takebacks: 0, looksUsed: false }, ending, 'me');
    expect(parseGame(g.pgn).moves.every((m) => m.clock === undefined)).toBe(true);
  });

  it('resigning a paused game from My games: a loss by resignation, the bot wins, with every move and the help used', () => {
    const p = pausedGameOf(liveNormal(), NOW);
    const g = resignedRecord(p, 6_000_000, 'me');
    expect(g).toMatchObject({ id: `app-resigned-${p.id}`, source: 'app', appMode: 'bot', botLevel: 4, result: 'loss', termination: 'resignation', plyCount: 5, playedAt: 6_000_000, coached: true });
    const parsed = parseGame(g.pgn);
    expect(parsed.headers.Result).toBe('1-0'); // the player had Black: White (the bot) wins
    expect(parsed.headers.Termination).toBe(RESIGNED_TEXT);
    expect(parsed.moves).toHaveLength(5);
  });

  it('resigning the same paused game twice gives the same record, so a second Resign saves no second loss', () => {
    const p = pausedGameOf(liveNormal(), NOW);
    expect(resignedRecord(p, 6_000_000, 'me').id).toBe(resignedRecord(p, 9_000_000, 'me').id);
  });

  it('resigning a game with the coach keeps it one', () => {
    const p = pausedGameOf({ ...liveNormal(), setup: { ...NORMAL, base: 0, inc: 0, withCoach: true }, takebacks: 0, looksUsed: false }, NOW);
    expect(resignedRecord(p, 7, 'me')).toMatchObject({ appMode: 'coach', coached: true, result: 'loss' });
  });
});

describe('the row of a paused game in My games', () => {
  it('who it is against, the side, how many moves and when it was last played', () => {
    const p = pausedGameOf(liveNormal(), NOW - 5 * 60_000);
    expect(pausedRow(p, NOW)).toEqual({ against: 'Bot level 4', kind: null, side: 'You play Black', moves: '3 moves', when: '5 minutes ago' });
  });

  it('names a game with the coach', () => {
    const p = pausedGameOf({ ...liveNormal(), setup: { ...NORMAL, withCoach: true } }, NOW);
    expect(pausedRow(p, NOW).kind).toBe('With the coach');
  });

  it('one move, in words', () => {
    const live = liveNormal();
    const p = pausedGameOf({ ...live, moves: live.moves.slice(0, 1), plyLog: live.plyLog.slice(0, 1) }, NOW);
    expect(pausedRow(p, NOW).moves).toBe('1 move');
  });

  it('when it was last played, in plain words', () => {
    expect(lastPlayed(NOW - 10_000, NOW)).toBe('just now');
    expect(lastPlayed(NOW - 60_000, NOW)).toBe('1 minute ago');
    expect(lastPlayed(NOW - 3 * 3_600_000, NOW)).toBe('3 hours ago');
    expect(lastPlayed(NOW - 3_600_000, NOW)).toBe('1 hour ago');
    expect(lastPlayed(NOW - 30 * 3_600_000, NOW)).toBe('yesterday');
    expect(lastPlayed(new Date(2026, 11, 3, 9).getTime(), new Date(2026, 11, 20, 9).getTime())).toBe('on 3 Dec');
    expect(lastPlayed(new Date(2025, 10, 3, 9).getTime(), new Date(2026, 11, 20, 9).getTime())).toBe('on 3 Nov 2025');
  });
});

// Found in a review: a game left while the colours' card ("Before the bot answers") was open is
// saved with no clock running. Opened with the colours switched off, no card waits: the bot answers, and its clock must
// run while it thinks.
describe('the clock that runs when a paused game is opened', () => {
  const live = liveNormal();
  const withCard = restoreGame(throughDisk(pausedGameOf({ ...live, looksStop: { fen: live.moves.at(-1)!.fen, marks: [] } }, NOW)))!;
  it('the card is still there (colours on): no clock runs until he answers it', () => {
    expect(runningOnOpen(withCard, true)).toBeNull();
  });
  it('the colours are off now: no card waits, so the clock of the side to move runs', () => {
    expect(runningOnOpen(withCard, false)).toBe(withCard.fen.split(' ')[1] === 'w' ? 'white' : 'black');
  });
  it('a game left without the card: as saved', () => {
    const plain = restoreGame(throughDisk(pausedGameOf(live, NOW)))!;
    expect(runningOnOpen(plain, false)).toBe(plain.running);
    expect(runningOnOpen(plain, true)).toBe(plain.running);
  });
});
