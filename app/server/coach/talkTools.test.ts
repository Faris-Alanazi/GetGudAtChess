// The tools of an open talk about his chess: any game by its id, any position, and a board shown beside the words. Made-up data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoachEvent } from '../../src/coach/protocol';
import { save, setDataDir } from './data';
import { setAppRoot } from './env';
import { madeUpChances, madeUpGame } from './madeUp';
import type { CoachEngine } from './nodeEngine';
import { newSession } from './session';
import { talkOf } from './talkTools';
import { runTool } from './tools';

const DAY = 86_400_000;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FORK = { spot: 'safe.fork' as const, best: 'Nxd4', refutation: ['d8g5'] };
/** He was White and lost to a fork on his fourth move (step 7). */
const white = madeUpGame({ id: 'white-1', source: 'chesscom', plyCount: 60, opponentName: 'Rook', playedAt: Date.now() - DAY });
/** He was Black, in a game from a set-up position that began with Black's move 30. */
const SETUP = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq - 0 30';
const black = madeUpGame({ id: 'black-1', plyCount: 60, playerColor: 'black', opponentName: 'Bishop', playedAt: Date.now() - 2 * DAY, pgn: `[SetUp "1"]\n[FEN "${SETUP}"]\n\n30... Nf6 31. d4 exd4 32. cxd4 Bb4+ *` });

const asked: string[] = [];
const engine: CoachEngine = {
  analyse: async (fen) => {
    asked.push(fen);
    return [{ uci: 'f3d4', san: 'Nxd4', win: 70, pv: ['f3d4', 'e5d4'], depth: 20 }] as never;
  },
  close: () => {},
};

let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-talk-tools-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
  for (const g of [white, black]) await save('games', g);
  await save('analyses', madeUpChances(white, [52, 52, 55, 60], 20, { 3: FORK }));
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
function talk() {
  const events: CoachEvent[] = [];
  const s = newSession(`talk-tools-${n++}`, undefined, 'test');
  const t = talkOf(s);
  const call = async (name: string, input: unknown = {}) => JSON.parse((await runTool({ s, engine, emit: (e) => events.push(e) }, name, input, t.tools)).content);
  const shown = () => events.flatMap((e) => (e.type === 'action' && e.action.type === 'position' ? [e.action] : []));
  return { s, t, events, call, shown };
}

describe('one of his games, by its id', () => {
  it('its overview, and then its moves without naming it again', async () => {
    const { s, call } = talk();
    expect(await call('get_game_overview', { game_id: 'white-1' })).toMatchObject({ game_id: 'white-1', opponent: 'Rook', why_he_lost: { the_move: { ply: 7 } } });
    expect(await call('get_move_details', { ply: 7 })).toMatchObject({ ply: 7, move: { san: 'Nxe5' }, played_by: 'the player' });
    expect(s.about).toBe('white-1');
    // another one, and back again
    expect(await call('get_move_details', { game_id: 'black-1', ply: 1 })).toMatchObject({ move: { san: 'Nf6' }, played_by: 'the player' });
    expect(await call('get_game_overview', {})).toMatchObject({ game_id: 'black-1', analysed: false });
  });

  it('the talk remembers it for his next message', async () => {
    const { s, call } = talk();
    await call('get_game_overview', { game_id: 'white-1' });
    const next = talkOf(s);
    await next.load();
    expect(next.bits().game?.id).toBe('white-1');
  });

  it('says so when there is no such game, or none was named yet', async () => {
    const { call } = talk();
    expect((await call('get_game_overview', {})).refused).toMatch(/Say which game: find_games gives the ids/);
    expect((await call('get_move_details', { game_id: 'nope', ply: 1 })).refused).toMatch(/There is no game with the id "nope"/);
  });
});

describe('show_position', () => {
  it('after a move of one of his games: his side at the bottom, with the way to that place in the game', async () => {
    const { s, call, shown } = talk();
    const r = await call('show_position', { game_id: 'white-1', ply: 7, title: 'After you took the pawn' });
    expect(r).toMatchObject({ shown: true, fen: expect.stringContaining('/4N3/'), whose_turn: 'black' });
    expect(shown()).toEqual([{ type: 'position', fen: r.fen, color: 'white', title: 'After you took the pawn', gameId: 'white-1', ply: 7, lastMove: 'f3e5' }]);
    expect(s.view).toMatchObject({ fen: r.fen, ply: 7, color: 'white' });
    // it stands in the saved talk, so that it is there when he comes back
    expect(s.transcript.at(-1)).toMatchObject({ role: 'coach', text: 'After you took the pawn', position: shown()[0] });
  });

  it('before a move, and with the numbers of the game itself in the link', async () => {
    const { call, shown } = talk();
    await call('show_position', { game_id: 'black-1', ply: 3, when: 'before' });
    // 31...exd4 is the third move played and ply 62 of the game: before it stands ply 61
    expect(shown()[0]).toMatchObject({ color: 'black', gameId: 'black-1', ply: 61, lastMove: 'd2d4', title: 'Your game against Bishop, before move 31' });
    const first = talk();
    await first.call('show_position', { game_id: 'white-1', ply: 1, when: 'before' });
    expect(first.shown()[0]).toMatchObject({ fen: START, ply: 0 });
    expect(first.shown()[0]).not.toHaveProperty('lastMove');
  });

  it('after the first moves of an opening, with its name', async () => {
    const { call, shown } = talk();
    expect(await call('show_position', { moves: ['e4', 'c6', 'd4', 'd5', 'e5'], color: 'black' })).toMatchObject({ shown: true, name: expect.stringMatching(/Caro-Kann Defense: Advance/) });
    expect(shown()[0]).toMatchObject({ color: 'black', lastMove: 'e4e5', title: expect.stringMatching(/Caro-Kann Defense: Advance/) });
    expect(shown()[0]).not.toHaveProperty('gameId');
  });

  it('any position that can happen, and only one of the three ways', async () => {
    const { call, shown } = talk();
    expect(await call('show_position', { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', title: 'A pawn that wants to become a queen' })).toMatchObject({ shown: true });
    expect(shown()[0]).toMatchObject({ color: 'white', title: 'A pawn that wants to become a queen' });
    expect((await call('show_position', { fen: '4k3/8/8/8/8/8/8/4QK2 w - - 0 1' })).refused).toMatch(/could take the king/);
    expect((await call('show_position', { fen: START, moves: ['e4'] })).refused).toMatch(/one of game_id with ply, moves, or fen/);
    expect((await call('show_position', {})).refused).toMatch(/one of game_id with ply, moves, or fen/);
    expect((await call('show_position', { moves: ['e4', 'e4'] })).refused).toMatch(/Move 2 \(e4\) is not legal there/);
    expect(shown()).toHaveLength(1);
  });

  it('a title that says something wrong is not shown: the app writes its own', async () => {
    const { s, call, shown } = talk();
    const r = await call('show_position', { game_id: 'white-1', ply: 7, title: 'The knight on a3 is alone' });
    expect(shown()[0].title).toBe('Your game against Rook, after move 4, knight takes on e5');
    expect(r.title_not_used).toMatch(/no knight on a3/);
    expect(s.incidents).toBe(1);
  });

  it('two boards in one answer are enough', async () => {
    const { call, shown } = talk();
    for (const ply of [1, 2, 3]) await call('show_position', { game_id: 'white-1', ply });
    expect(shown()).toHaveLength(2);
    expect((await call('show_position', { game_id: 'white-1', ply: 4 })).refused).toMatch(/Two boards/);
  });
});

describe('a position in a talk without a board', () => {
  it('nothing is shown yet: the tool asks for one instead of taking the start of a game', async () => {
    asked.length = 0;
    const { call } = talk();
    for (const t of ['evaluate_position', 'evaluate_move', 'list_threats', 'attackers', 'read_move']) {
      expect((await call(t, { move: 'e4', square: 'e4' })).refused, t).toMatch(/No position is shown yet/);
    }
    expect(asked).toEqual([]);
  });

  it('the one that was shown last, with his colour in it', async () => {
    const { call } = talk();
    await call('show_position', { game_id: 'white-1', ply: 7, when: 'before' });
    expect(await call('evaluate_position')).toMatchObject({ he_plays: 'white', his_winning_chance: 70 });
  });

  it('a position of the game that is talked about is his too, and so is what comes after a move that was looked at', async () => {
    const { call } = talk();
    const { fen_before } = await call('get_move_details', { game_id: 'white-1', ply: 7 });
    expect(await call('evaluate_position', { fen: fen_before })).toMatchObject({ he_plays: 'white' });
    const { fen_after } = await call('evaluate_move', { fen: fen_before, move: 'd3' });
    expect(await call('evaluate_position', { fen: fen_after })).toMatchObject({ he_plays: 'white', his_winning_chance: 30 });
  });

  it('a position of no game: nobody\'s, unless the coach says which side he has', async () => {
    const { call } = talk();
    await call('get_game_overview', { game_id: 'white-1' });
    const fen = 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(await call('evaluate_position', { fen })).not.toHaveProperty('he_plays');
    expect(await call('evaluate_position', { fen, he_plays: 'black' })).toMatchObject({ he_plays: 'black', his_winning_chance: 30 });
  });
});

describe('what he has done', () => {
  it('his games, his mistakes, his numbers and an opening', async () => {
    const { call } = talk();
    expect(await call('find_games', { result: 'lost' })).toMatchObject({ found: 2, games: [{ game_id: 'white-1' }, { game_id: 'black-1' }] });
    expect(await call('find_mistakes', { kind: 'safe.fork' })).toMatchObject({ found: 1, mistakes: [{ game_id: 'white-1', ply: 7 }] });
    expect(await call('get_evaluation', { speed: 'rapid' })).toMatchObject({ about: 'his rapid games', games_analysed: 1 });
    expect((await call('get_evaluation', { speed: 'bullet' })).refused).toMatch(/speed must be one of all, blitz, rapid/);
    expect(await call('get_opening', { name: 'Caro-Kann' })).toMatchObject({ in_the_course: true, he_plays: 'black' });
    expect(await call('get_player_file')).toHaveProperty('player_file');
  });

  it('the moves of an opening may be named afterwards', async () => {
    const { s, call } = talk();
    await call('get_opening', { moves: ['e4', 'c6', 'd4', 'd5', 'e5'] });
    expect(s.allowedSans).toEqual(expect.arrayContaining(['c6', 'd5', 'e5']));
    expect(s.knownFens).toHaveLength(1);
  });
});
