// The facts about one position: which positions are taken, and whose side they are told from.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CoachEvent } from '../../src/coach/protocol';
import { setDataDir } from './data';
import { newSession } from './session';
import type { CoachEngine } from './nodeEngine';
import { LOOK_MS, lookAhead } from './positionTools';
import { runTool } from './tools';
import type { ToolCtx } from './toolKit';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** After 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4: White to move, the knight on d4 hits f3. */
const FEN = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

let dir = '';
beforeAll(() => setDataDir((dir = mkdtempSync(path.join(os.tmpdir(), 'coach-position-test-')))));
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

const asked: string[] = [];
const engine: CoachEngine = {
  analyse: async (fen) => {
    asked.push(fen);
    return [{ uci: 'f3d4', san: 'Nxd4', win: 70, pv: ['f3d4', 'e5d4'], depth: 20 }] as never;
  },
  close: () => {},
};
let n = 0;
const open = (over: Partial<ToolCtx> = {}) => {
  const events: CoachEvent[] = [];
  const s = newSession(`position-tools-${n++}`, undefined, 'test');
  const ctx: ToolCtx = { s, engine, emit: (e) => events.push(e), ...over };
  return { s, events, call: async (name: string, input: unknown) => JSON.parse((await runTool(ctx, name, input)).content) };
};

describe('the position a tool is asked about', () => {
  it('one that cannot happen in a game is refused before the engine sees it', async () => {
    asked.length = 0;
    const { call } = open();
    for (const [fen, why] of [
      ['8/8/8/8/8/8/8/K7 w - - 0 1', /not a valid position/],
      ['nonsense', /not a valid position/],
      // White to move, and Black's king stands in check already
      ['4k3/8/8/8/8/8/8/4QK2 w - - 0 1', /could take the king/],
    ] as const) {
      for (const tool of ['evaluate_position', 'evaluate_move', 'list_threats', 'attackers', 'read_move']) {
        expect((await call(tool, { fen, move: 'Kb1', square: 'e4' })).refused, `${tool} ${fen}`).toMatch(why);
      }
    }
    expect(asked).toEqual([]);
  });

  it('the board he has set up is looked at the same way', async () => {
    const { s, call } = open();
    s.board = { fen: '4k3/8/8/8/8/8/8/4QK2 w - - 0 1', ply: 0, inSideLine: false };
    expect((await call('evaluate_position', {})).refused).toMatch(/could take the king/);
  });

  it('rights that are not there are left out, so that the engine and the board agree', async () => {
    asked.length = 0;
    await open().call('evaluate_position', { fen: '4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1' });
    expect(asked).toEqual(['4k3/8/8/8/8/8/8/4K2R w K - 0 1']);
  });
});

describe('how long he waits for the engine', () => {
  /** Every question to the engine: the position, how many moves, and the time it has. */
  const watched = () => {
    const seen: string[] = [];
    const slow: CoachEngine = { analyse: async (fen, nodes, lines, only, maxMs) => { seen.push([fen, nodes, lines, maxMs].join('|')); return engine.analyse(fen, nodes, lines, only, maxMs); }, close: () => {} };
    return { seen, slow };
  };

  it('every look ends after a time, also on a busy computer', async () => {
    const { seen, slow } = watched();
    const { s, call } = open({ engine: slow });
    s.board = { fen: FEN, ply: 0, inSideLine: false };
    await call('evaluate_position', {});
    await call('evaluate_move', { move: 'Nxe5' });
    await call('read_move', { move: 'Nxe5' });
    await call('ask_question', { kind: 'best_move', question: 'What would you play?' });
    expect(seen.length).toBeGreaterThan(5);
    for (const q of seen) expect(Number(q.split('|')[3]), q).toBeLessThanOrEqual(LOOK_MS);
  });

  it('the look at the board ahead is the very question the tools ask', async () => {
    const { seen, slow } = watched();
    lookAhead(slow, FEN);
    await open({ engine: slow }).call('evaluate_position', { fen: FEN });
    await open({ engine: slow }).call('evaluate_move', { fen: FEN, move: 'Nxe5' });
    expect(new Set(seen.slice(0, 3)).size).toBe(1);
    // a board that cannot be, or none: the engine is not asked
    seen.length = 0;
    lookAhead(slow, undefined);
    lookAhead(slow, 'nonsense');
    lookAhead(slow, '4k3/8/8/8/8/8/8/4QK2 w - - 0 1');
    expect(seen).toEqual([]);
  });
});

describe('whose side a position is told from', () => {
  it('his, when the tool knows which colour he has, also without a game', async () => {
    const white = await open({ him: 'white' }).call('evaluate_position', { fen: FEN });
    expect(white).toMatchObject({ he_plays: 'white', his_winning_chance: 70 });
    const black = await open({ him: 'black' }).call('evaluate_position', { fen: FEN });
    expect(black).toMatchObject({ he_plays: 'black', his_winning_chance: 30 });
    expect(await open().call('evaluate_position', { fen: FEN })).not.toHaveProperty('his_winning_chance');
  });

  it('the reason of a move of the other side says "they"', async () => {
    const bad: CoachEngine = {
      analyse: async (fen) => (fen === FEN
        ? [{ uci: 'f3d4', san: 'Nxd4', win: 70, pv: ['f3d4', 'e5d4'] }]
        : [{ uci: 'd8g5', san: 'Qg5', win: 75, pv: ['d8g5', 'e5f7', 'g5g2'] }]) as never,
      close: () => {},
    };
    const his = await open({ engine: bad, him: 'white' }).call('evaluate_move', { fen: FEN, move: 'Nxe5' });
    const theirs = await open({ engine: bad, him: 'black' }).call('evaluate_move', { fen: FEN, move: 'Nxe5' });
    expect(his.what_goes_wrong.said_as).toMatch(/^"you" is the player/);
    expect(theirs.what_goes_wrong.said_as).toMatch(/^"they" is the opponent/);
  });

  it('a move comes with the position after it, to look one move further', async () => {
    const r = await open().call('evaluate_move', { fen: START, move: 'e4' });
    expect(r.fen_after).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });
});
