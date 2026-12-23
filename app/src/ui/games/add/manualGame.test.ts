import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../../contracts/types';
import { parseGame } from '../../../core';
import { countsForEvaluation, eligibleGames } from '../../../eval/matrix';
import { gameLabel, matchesOrigin } from '../origin';
import {
  DETAILS_MISSING, dateOf, draftFor, manualRecord, missingDetails, playedAtFor, resultFor, speedOfTimeControl, type DetailsDraft, type ManualDetails,
} from './manualGame';
import { readPastedGame } from './readPasted';

const NOW = new Date(2026, 11, 20, 15, 30).getTime();
const TODAY = dateOf(NOW);

/** A 12-move game (24 plies): long enough for Progress. */
const LONG = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. d5 Bf6 10. Re1 Ne7 11. Rxe4 d6 12. Bg5 Bxg5';

const details = (p: Partial<ManualDetails> = {}): ManualDetails => ({ side: 'white', result: 'win', opponent: '', date: TODAY, speed: 'rapid', ...p });

function pasted(text: string) {
  const r = readPastedGame(text);
  if (!r.ok) throw new Error(r.message);
  return r.game;
}

describe('the result, filled in from the game', () => {
  it('turns the written result into won, lost or draw for the side chosen', () => {
    expect(resultFor('1-0', 'white')).toBe('win');
    expect(resultFor('1-0', 'black')).toBe('loss');
    expect(resultFor('0-1', 'black')).toBe('win');
    expect(resultFor('0-1', 'white')).toBe('loss');
    expect(resultFor('1/2-1/2', 'white')).toBe('draw');
    expect(resultFor(undefined, 'white')).toBeUndefined();
  });
});

describe('the details: what must be chosen', () => {
  it('the side and the result are required; nothing else is', () => {
    expect(missingDetails({ side: null, result: null })).toBe(DETAILS_MISSING.both);
    expect(missingDetails({ side: 'white', result: null })).toBe(DETAILS_MISSING.result);
    expect(missingDetails({ side: null, result: 'draw' })).toBe(DETAILS_MISSING.side);
    expect(missingDetails({ side: 'black', result: 'loss' })).toBeNull();
  });
});

describe('a game added by hand: the record saved in My games', () => {
  it('pasted as White: its moves, side, result, opponent, date, where and speed', () => {
    const g = pasted(LONG);
    const rec = manualRecord(g, details({ opponent: ' Omar ', venue: 'board' }), { now: NOW, playerName: 'me' });
    expect(rec).toMatchObject({
      id: `hand-${NOW}`, source: 'manual', playedAt: NOW, speed: 'rapid', rated: false, playerColor: 'white', playerName: 'me',
      opponentName: 'Omar', result: 'win', plyCount: 24, venue: 'board', timeControl: '-', baseSeconds: 0, incrementSeconds: 0,
    });
    expect(rec.coached).toBeUndefined();
    expect(rec.botLevel).toBeUndefined();
    const back = parseGame(rec.pgn);
    expect(back.moves.map((m) => m.san)).toEqual(g.moves.map((m) => m.san));
    expect(back.headers).toMatchObject({ White: 'me', Black: 'Omar', Result: '1-0', Event: 'Added by hand', Site: 'Over the board' });
  });

  it('is labelled "Added by hand" and found by the filter', () => {
    const rec = manualRecord(pasted(LONG), details(), { now: NOW, playerName: 'me' });
    expect(gameLabel(rec)).toBe('Added by hand');
    expect(matchesOrigin(rec, 'hand')).toBe(true);
    expect(matchesOrigin(rec, 'here')).toBe(false);
  });

  it('as Black, lost: the result line says White won', () => {
    const rec = manualRecord(pasted(LONG), details({ side: 'black', result: 'loss', opponent: '' }), { now: NOW, playerName: 'me' });
    expect(rec).toMatchObject({ playerColor: 'black', result: 'loss', opponentName: 'Opponent' });
    expect(parseGame(rec.pgn).headers).toMatchObject({ White: 'Opponent', Black: 'me', Result: '1-0' });
  });

  it('a game from a set-up position keeps it', () => {
    const g = pasted('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"]\n\n30... Kd7 31. e4 Kd6');
    const rec = manualRecord(g, details({ result: 'draw' }), { now: NOW, playerName: 'me' });
    const back = parseGame(rec.pgn);
    expect(back.startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30');
    expect(back.moves.map((m) => m.ply)).toEqual([60, 61, 62]);
    expect(back.headers.Result).toBe('1/2-1/2');
  });

  it('keeps the clocks and the time control of a pasted game that has them', () => {
    const g = pasted('[TimeControl "600+5"]\n\n1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:55]}');
    const rec = manualRecord(g, details(), { now: NOW, playerName: 'me' });
    expect(rec).toMatchObject({ timeControl: '600+5', baseSeconds: 600, incrementSeconds: 5 });
    expect(parseGame(rec.pgn).moves.map((m) => m.clock)).toEqual([598, 595]);
  });

  it('how it ended on the board is kept; otherwise it is "other"', () => {
    expect(manualRecord(pasted('1. f3 e5 2. g4 Qh4#'), details({ side: 'black' }), { now: NOW, playerName: 'me' }).termination).toBe('checkmate');
    expect(manualRecord(pasted(LONG), details(), { now: NOW, playerName: 'me' }).termination).toBe('other');
  });

  it('the date: today is now; another day is noon of that day', () => {
    expect(playedAtFor(TODAY, NOW)).toBe(NOW);
    expect(playedAtFor('2026-12-18', NOW)).toBe(new Date(2026, 11, 18, 12).getTime());
    expect(playedAtFor('not a date', NOW)).toBe(NOW);
  });

  it('the speed a time control means', () => {
    expect(speedOfTimeControl('600+5')).toBe('rapid');
    expect(speedOfTimeControl('180+2')).toBe('blitz');
    expect(speedOfTimeControl('60')).toBe('bullet');
    expect(speedOfTimeControl('1/259200')).toBe('daily');
    expect(speedOfTimeControl(undefined)).toBeUndefined();
    expect(speedOfTimeControl('-')).toBeUndefined();
  });
});

describe('Progress keeps today\'s rules', () => {
  const analysis = { summary: { accuracy: 80 } } as unknown as GameAnalysis;
  const helped: GameRecord = {
    id: 'app-1', source: 'app', pgn: '', playedAt: NOW, timeControl: '600', baseSeconds: 600, incrementSeconds: 0, speed: 'rapid',
    rated: false, playerColor: 'white', playerName: 'me', opponentName: 'Bot level 3 (Casual)', result: 'win', termination: 'checkmate',
    plyCount: 40, botLevel: 3, appMode: 'bot', coached: true,
  };

  it('counts a rapid game added by hand, and leaves out a game where the player had help', () => {
    const byHand = manualRecord(pasted(LONG), details(), { now: NOW, playerName: 'me' });
    expect(countsForEvaluation(byHand)).toBe(true);
    expect(countsForEvaluation(helped)).toBe(false);
    const counted = eligibleGames([byHand, helped], { [byHand.id]: analysis, [helped.id]: analysis }, 'all').map((g) => g.id);
    expect(counted).toEqual([byHand.id]);
  });

  it('a normal bot game without help counts, as before', () => {
    expect(countsForEvaluation({ ...helped, coached: undefined })).toBe(true);
  });

  it('a hand-added game too short, or of a speed Progress does not count, is left out as before', () => {
    expect(countsForEvaluation(manualRecord(pasted('1. e4 e5 2. Nf3'), details(), { now: NOW, playerName: 'me' }))).toBe(false);
    expect(countsForEvaluation(manualRecord(pasted(LONG), details({ speed: 'daily' }), { now: NOW, playerName: 'me' }))).toBe(false);
  });
});

describe('the details form, filled in from what the game itself says', () => {
  const blank = (): DetailsDraft => ({ side: null, result: null, opponent: '', date: TODAY, venue: null, speed: 'rapid' });
  const facts = { white: 'Me', black: 'Sam', result: '1-0' as const, date: '2026-11-02', timeControl: '180+2' };

  it('the result follows the side chosen, once there is one', () => {
    expect(draftFor(blank(), [], facts, '').result).toBeNull();
    expect(draftFor({ ...blank(), side: 'white' }, ['side'], facts, '').result).toBe('win');
    expect(draftFor({ ...blank(), side: 'black' }, ['side'], facts, '').result).toBe('loss');
    expect(draftFor({ ...blank(), side: 'black' }, ['side'], { ...facts, result: '1/2-1/2' }, '').result).toBe('draw');
  });

  it('the side is chosen for the player when the game names them, and the opponent is the other name', () => {
    const d = draftFor(blank(), [], facts, ' me ');
    expect(d.side).toBe('white');
    expect(d.opponent).toBe('Sam');
    expect(d.result).toBe('win');
    // no name, or the same name on both sides: the player chooses
    expect(draftFor(blank(), [], facts, '').side).toBeNull();
    expect(draftFor(blank(), [], { ...facts, black: 'Me' }, 'me').side).toBeNull();
  });

  it('what the player chose or typed is never changed', () => {
    const d = draftFor({ ...blank(), side: 'white', result: 'draw', opponent: 'Alex', speed: 'daily', date: '2026-12-01' },
      ['side', 'result', 'opponent', 'speed', 'date'], facts, 'me');
    expect(d).toMatchObject({ side: 'white', result: 'draw', opponent: 'Alex', speed: 'daily', date: '2026-12-01' });
  });

  it('the date and the speed come from the game when it has them; "?" names are not names', () => {
    const d = draftFor({ ...blank(), side: 'white' }, ['side'], { ...facts, black: '?' }, '');
    expect(d.date).toBe('2026-11-02');
    expect(d.speed).toBe('blitz');
    expect(d.opponent).toBe('');
    // nothing known: the defaults stay (today, Rapid)
    expect(draftFor(blank(), [], {}, '')).toEqual(blank());
  });
});
