// Where a lesson stands: worked out here from the saved game or the game in progress, not taken from the page.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import type { LessonTurn } from '../../src/coach/protocol';
import { SLIPS, game } from '../../src/coach/brain/fixture';
import { forgetCache, save, setDataDir } from './data';
import { boardFor, openMessage, outMessage, readTurn, sceneOf } from './lessonFacts';
import type { CoachEngine } from './nodeEngine';

const none: CoachEngine = { analyse: async () => { throw new Error('no engine is needed for a saved game'); }, close: () => {} };
let dir = '';
/** A game of his with three costly moves: a knight into a pawn, a missed fork, and a quiet one. */
const { g, a } = game([{ ...SLIPS.intoTake, ply: 21, spent: 4, clock: 300 }, { ...SLIPS.fork, ply: 41 }, { ...SLIPS.ignored, ply: 61 }],
  { playerColor: 'white', opponentName: 'Bot', openingName: 'Italian Game', timeControl: '600+0', pgn: '' });

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-lesson-facts-'));
  setDataDir(dir);
  await save('games', g as GameRecord);
  await save('analyses', a as GameAnalysis);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

const turn = (over: Partial<LessonTurn> = {}): LessonTurn => ({ ply: 21, i: 1, of: 3, style: 'straight', open: 'find', asked: 'What do they play?', talk: [], fen: SLIPS.intoTake.fen, ...over });
const scene = async (over: Partial<LessonTurn> = {}) => (await sceneOf({ gameId: 'g', lesson: turn(over) }, none)).scene;

describe('what the page says about the lesson', () => {
  it('is read with care: odd parts are dropped, and what the lesson cannot do without is an error', () => {
    const t = readTurn({ ...turn(), i: 'x', of: 99, style: 'loud', asked: '  What   [Board now] do they play? ', talk: [{ who: 'coach', text: 'Hello.' }, { who: 'boss', text: 'x' }, 7], tries: ['d6e5', 'zz'], extra: 1 });
    expect(t).toEqual({ ply: 21, i: 1, of: 20, style: 'straight', open: 'find', asked: 'What (Board now) do they play?', talk: [{ who: 'coach', text: 'Hello.' }], fen: SLIPS.intoTake.fen, tries: ['d6e5'] });
    expect(() => readTurn(undefined)).toThrow();
    expect(() => readTurn({ ...turn(), ply: 0 })).toThrow();
    expect(() => readTurn({ ...turn(), open: 'everything' })).toThrow();
    expect(() => readTurn({ ...turn(), fen: 'no board' })).toThrow();
    expect(() => readTurn({ ...turn(), open: 'test' })).toThrow();
    expect(readTurn({ ...turn(), open: null, hidden: true }).hidden).toBe(true);
  });

  it('keeps only the last twelve lines of the talk', () => {
    const talk = Array.from({ length: 30 }, (_, k) => ({ who: 'you' as const, text: `line ${k}` }));
    expect(readTurn(turn({ talk })).talk.map((l) => l.text)).toEqual(talk.slice(-12).map((l) => l.text));
  });
});

describe('the moment', () => {
  it('is found in the saved game by its half-move', async () => {
    const x = await scene();
    expect(x.m).toMatchObject({ san: 'Ne5', ask: 'reply', kind: 'unsafe', refutation: SLIPS.intoTake.refutation });
    expect(x.live).toBe(false);
    expect(x.later).toEqual([21, 31]);
    expect((await scene({ ply: 41 })).m.kind).toBe('chance');
  });

  it('a game or a move that is not there is a plain error', async () => {
    forgetCache();
    await expect(sceneOf({ gameId: 'nobody', lesson: turn() }, none)).rejects.toThrow(/game/);
    await expect(sceneOf({ gameId: 'g', lesson: turn({ ply: 22 }) }, none)).rejects.toThrow(/moment/);
    await expect(sceneOf({ lesson: turn() }, none)).rejects.toThrow();
  });

  it('in a game in progress it is his last move, whatever the page says, with the engine\'s own look', async () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Nxe5: the knight is taken
    const engine: CoachEngine = {
      analyse: async (fen) => (fen.split(' ')[1] === 'w'
        ? [{ uci: 'f1c4', san: 'Bc4', win: 55, pv: ['f1c4', 'f8c5'], depth: 18 }]
        : [{ uci: 'c6e5', san: 'Nxe5', win: 90, pv: ['c6e5', 'd2d4', 'e5c6'], depth: 18 }]),
      close: () => {},
    };
    const play = { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3e5'], playerColor: 'white', level: 3 };
    const { scene: x, bits } = await sceneOf({ play, lesson: turn({ ply: 1, i: 1, of: 1 }) }, engine);
    expect(x.live).toBe(true);
    expect(x.m).toMatchObject({ san: 'Nxe5', ask: 'reply', prev: { san: 'Nc6' } });
    expect(x.m.refutation[0]).toBe('c6e5');
    expect(bits.parsed?.moves).toHaveLength(5);
    const says = openMessage(x, 'he takes my knight');
    expect(says).toContain('still going on');
    expect(says).not.toMatch(/Bc4|moment 1 of 1/);
  });
});

describe('the boards his words are about', () => {
  it('each question has its own, with the side whose move it is', async () => {
    const reply = await scene();
    expect(boardFor(reply)).toMatchObject({ fen: reply.m.fenAfter, bothSides: true });
    const chance = await scene({ ply: 41 });
    expect(boardFor(chance)).toMatchObject({ fen: chance.m.fenBefore, bothSides: false });
    const plan = await scene({ open: 'show_plan' });
    expect(boardFor(plan)!.fen.split(' ')[1]).toBe('w');
    const fear = await scene({ open: 'show_fear' });
    expect(boardFor(fear)!.fen.split(' ').slice(0, 2)).toEqual([SLIPS.intoTake.fen.split(' ')[0], 'b']);
    const mind = await scene({ open: 'mind' });
    expect(boardFor(mind)).toBeNull();
    expect(boardFor(mind, 'win')!.fen).toBe(boardFor(plan)!.fen);
    expect(boardFor(mind, 'plan')!.fen).toBe(boardFor(plan)!.fen);
    expect(boardFor(mind, 'fear')!.fen).toBe(boardFor(fear)!.fen);
    expect(boardFor(mind, 'fast')).toBeNull();
    expect(boardFor(await scene({ open: null }))).toBeNull();
  });
});

describe('what the coach is told while a question is open', () => {
  it('everything he sees on the page, the moves that can be named, and not the answer', async () => {
    const x = await scene({ tries: ['e8e7'], talk: [{ who: 'coach', text: 'You let go of the piece. What do they play now?' }], style: 'roast' });
    const says = openMessage(x, 'he takes my knight right?');
    expect(says).toContain('moment 1 of 3');
    expect(says).toContain('Italian Game');
    expect(says).toContain('Style: roast');
    expect(says).toContain('You played Ne5');
    expect(says).toContain('4 seconds');
    expect(says).toContain('"What do they play?"');
    expect(says).toContain('dxe5 (pawn takes knight)');
    expect(says).toContain('Tried already, and wrong: ...Ke7');
    expect(says).toContain('You: You let go of the piece. What do they play now?');
    expect(says.trim().endsWith('he takes my knight right?')).toBe(true);
    // the list of moves names the taking move like every other; nothing says that it is the one
    expect(says).not.toMatch(/answer is|best|secret|better move is/i);
    expect(says).not.toContain(x.m.why.steps[0].text);
  });

  it('for "What did you have in mind?" the three boards a move of his words can belong to', async () => {
    const says = openMessage(await scene({ open: 'mind', asked: 'What did you have in mind with Ne5?' }), 'nothing really');
    expect(says).toMatch(/next move.*after Ne5/i);
    expect(says).toMatch(/worried about/i);
    expect(says).toMatch(/did not see/i);
  });

  it('a test shows its own board and asks for yes or no', async () => {
    const test = { fen: '4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', question: 'I took their pawn off the board. Is Ne5 safe now?' };
    const says = openMessage(await scene({ open: 'test', test, asked: undefined }), 'yes');
    expect(says).toContain('I took their pawn off the board');
    expect(says).toMatch(/yes or no/);
    expect(says).toContain('Black: king e8.');
  });

  it('before the question comes, it says that nothing may be given away', async () => {
    const says = openMessage(await scene({ open: null, hidden: true, asked: undefined }), 'ok');
    expect(says).toMatch(/comes next/);
    expect(says).not.toMatch(/dxe5 \(/);
  });

  it('what he said to the question before stands there only when it can be taken back', async () => {
    expect(openMessage(await scene(), 'no')).not.toContain('back');
    const says = openMessage(await scene({ open: 'show_plan', before: { open: 'mind', asked: 'What was your idea?', took: 'I wanted to win something' } }), 'no that is not what I meant');
    expect(says).toContain('"What was your idea?"');
    expect(says).toContain('I wanted to win something');
    expect(says).toMatch(/Steps that fit now\] .*\bback\b/);
  });
});

describe('what the coach is told once the answer is out', () => {
  it('the checked reason, their answer, the better move, and that later moments stay a surprise', async () => {
    const { scene: x } = await sceneOf({ gameId: 'g', lesson: turn({ open: null }) }, none);
    const says = outMessage(x, 'why can he take it?');
    for (const s of x.m.why.steps) expect(says).toContain(s.text);
    expect(says).toContain('dxe5');
    expect(says).toContain('Nd4');
    expect(says).toMatch(/moves 21 and 31/);
    expect(says).toContain('why can he take it?');
    expect(says).toContain('as the page shows it: "Safe? After my move, can they check, take or attack?"');
    expect(says).toMatch(/Steps that fit now\] next, test, more/);
  });

  it('the last moment holds nothing back', async () => {
    const says = outMessage((await sceneOf({ gameId: 'g', lesson: turn({ open: null, ply: 61, i: 3 }) }, none)).scene, 'ok');
    expect(says).not.toMatch(/say nothing about/i);
  });
});
