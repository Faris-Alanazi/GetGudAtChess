// The coach's tools for a saved game: the numbers of the moves, the marks, the drills it saves.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import type { CoachEvent } from '../../src/coach/protocol';
import { parseGame } from '../../src/core/pgn';
import { SPECIAL_VERSION } from '../../src/core/special';
import { runChatTurn } from './chat';
import { save, setDataDir } from './data';
import { setAppRoot } from './env';
import { madeUpAnalysis, madeUpGame } from './madeUp';
import type { CoachEngine } from './nodeEngine';
import { scripted } from './scripted';
import { newSession } from './session';
import { runTool } from './tools';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const appRoot = fileURLToPath(new URL('../..', import.meta.url));
const engine: CoachEngine = { analyse: async () => [], close: () => {} };
const game = madeUpGame();

// A game that began from a set-up position: Black moved first, at move 30. The coach's board numbers (board state, go_to_move,
// show_line from_ply, the drawings) count steps from the start of the game, as the game's page does; the saved analysis uses
// the game's own plies (60, 61 ...). They meet here. He (White) lost 30 with 32. cxd4: ply 63, step 4.
const SETUP_FEN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq - 0 30';
const setupGame = madeUpGame({ id: 'setup-game-1', pgn: `[SetUp "1"]\n[FEN "${SETUP_FEN}"]\n\n30... Nf6 31. d4 exd4 32. cxd4 Bb4+ *`, plyCount: 5 });
const setupParsed = parseGame(setupGame.pgn);
const setupAnalysis = () => madeUpAnalysis(setupGame, { 63: { cost: 30, cause: 'hung_piece', best: 'O-O', refutation: ['c5b4'] } });

let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-tools-test-'));
  setAppRoot(appRoot);
  setDataDir(dir);
  await save('games', game);
  await save('games', setupGame);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

function open(id: string, g: GameRecord, analysis: GameAnalysis, e = engine) {
  const events: CoachEvent[] = [];
  const ctx = { s: newSession(id, g.id, 'test'), game: g, analysis, parsed: parseGame(g.pgn), engine: e, emit: (x: CoachEvent) => events.push(x) };
  return { events, call: async (name: string, input: unknown) => JSON.parse((await runTool(ctx, name, input)).content) };
}

describe('a game that began from a set-up position', () => {
  it("the coach's tools give and take the same steps: the overview, the move details and go_to_move agree", async () => {
    const { call, events } = open('setup-tools-1', setupGame, setupAnalysis());
    expect((await call('get_game_overview', {})).his_costly_moves_biggest_first[0]).toMatchObject({ ply: 4, move_number: 32 });
    // these moves are all known Giuoco Piano theory, so the board (and the coach) shows Book
    expect(await call('get_move_details', { ply: 4 })).toMatchObject({ ply: 4, move_number: 32, lost: 30, label: 'book' });
    await call('go_to_move', { ply: 4 });
    expect(events.find((e) => e.type === 'action')).toMatchObject({ action: { type: 'go_to_move', ply: 4, fen: setupParsed.moves[3].fenAfter } });
  });

  it('the coach is told the moves with their own numbers: "30...Nf6 31.d4"', async () => {
    const s = await runChatTurn(
      { sessionId: 'setup-header-1', gameId: setupGame.id, message: 'Hi', board: { fen: setupParsed.moves[3].fenAfter, ply: 4, inSideLine: false } },
      () => {},
      { stream: scripted([{ text: ['Fine.'] }]), engine, skipCap: true, analyses: { [setupGame.id]: setupAnalysis() } },
    );
    const told = JSON.stringify(s.messages[0]);
    expect(told).toContain('Moves: 30...Nf6 31.d4 exd4 32.cxd4 Bb4+');
    expect(told).toContain('the game after move 32. cxd4 (ply 4)');
  });
});

describe('the marks and the drills', () => {
  it('the move details give the mark the board shows: Book, Miss with its reason, Great when saved', async () => {
    // 1.e4 is a book move: the board shows Book, whatever the engine's label
    const opening = await open('marks-1', game, madeUpAnalysis(game)).call('get_move_details', { ply: 1 });
    expect(opening).toMatchObject({ label: 'book', mark_reason: expect.stringMatching(/known opening move/) });
    // with no list of openings nothing is book: a Miss comes with its reason, a saved Great with its own
    setAppRoot(os.tmpdir());
    const a = setupAnalysis();
    Object.assign(a.moves.find((m) => m.ply === 63)!, { label: 'miss' });
    Object.assign(a.moves.find((m) => m.ply === 61)!, { special: 'great', specialWhy: { turned: true } });
    a.specialVersion = SPECIAL_VERSION;
    const { call } = open('marks-2', setupGame, a);
    expect(await call('get_move_details', { ply: 4 })).toMatchObject({ label: 'miss', mark_reason: 'Your opponent gave you a winning chance (32.O-O was best). This lets it slip.' });
    expect(await call('get_move_details', { ply: 2 })).toMatchObject({ label: 'great', mark_reason: 'This move turned the game around.' });
    setAppRoot(appRoot);
  });

  it('a drill the coach saves is marked as the coach\'s ("coach:<game>:<ply>"), so the game\'s list of costly moves never retires it', async () => {
    const sure: CoachEngine = { analyse: async () => [{ uci: 'g1f3', san: 'Nf3', win: 70, pv: ['g1f3'] }, { uci: 'a2a3', san: 'a3', win: 40, pv: ['a2a3'] }] as never, close: () => {} };
    const { call, events } = open('drill-save-1', game, madeUpAnalysis(game), sure);
    await call('save_drill', { ply: 3 });
    expect(events.find((e) => e.type === 'action')).toMatchObject({ action: { type: 'drill_saved', drill: { id: `coach:${game.id}:3`, gameId: game.id, ply: 3 } } });
    // a position the app already made from the game's costly moves is not saved twice
    await save('drills', { id: `${game.id}:5`, bestSan: 'Bc4' });
    expect(await call('save_drill', { ply: 5 })).toMatchObject({ already_saved: true });
  });
});

describe('brief by default', () => {
  const five = { text: ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.', 'Seven.'] };
  const ask = async (sessionId: string, message: string) => {
    const events: CoachEvent[] = [];
    const s = await runChatTurn({ sessionId, gameId: game.id, message, board: { fen: START, ply: 0, inSideLine: false } }, (e) => events.push(e), { stream: scripted([five]), engine, skipCap: true });
    return { s, events, said: events.flatMap((e) => (e.type === 'sentence' ? [e.text] : [])) };
  };

  it('shows and speaks at most two sentences of a normal reply, quietly', async () => {
    const { s, events, said } = await ask('brief-1', 'Why?');
    expect(said).toEqual(['One.', 'Two.']);
    expect(events.some((e) => e.type === 'incident')).toBe(false);
    expect(s.incidents).toBe(0);
    expect(s.droppedSentences).toBe(5);
    expect(s.transcript.filter((t) => t.role === 'coach')).toHaveLength(2);
  });

  it('allows four after "Tell me more"', async () => {
    expect((await ask('brief-2', 'Tell me more about this move.')).said).toEqual(['One.', 'Two.', 'Three.', 'Four.']);
  });
});
