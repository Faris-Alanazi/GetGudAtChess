// The facts about a move in a game in progress, with a made-up engine.
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../src/contracts/types';
import type { PlayContext } from '../../src/coach/protocol';
import { playLine } from './check';
import type { CoachEngine } from './nodeEngine';
import { PLAY_CHECK_NODES, PLAY_LOOK_MS, PlayInputError, classifyTheme, lastMoveFacts, parsePlay, playCheckOf, prepareLook } from './play';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? : White mates with queen takes on f7.
const MATE_GAME: PlayContext = {
  startFen: START, moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'], playerColor: 'white', level: 3,
};
const r = playLine(START, MATE_GAME.moves);
const MATE_FEN = r.ok ? r.moves[r.moves.length - 1].fenAfter : '';

// 1. e4 e5 2. Qh5 (the player's move; the stub engine calls it a slip, knight to f3 was best)
const SLIP_GAME: PlayContext = { ...MATE_GAME, moves: ['e2e4', 'e7e5', 'd1h5'] };
const r2 = playLine(START, ['e2e4', 'e7e5']);
const SLIP_BEFORE = r2.ok ? r2.moves[1].fenAfter : '';

function line(uci: string, san: string, win: number, extra: Partial<EngineLine> = {}): EngineLine {
  return { uci, san, win, pv: [uci], depth: 20, ...extra };
}

const engine: CoachEngine = {
  analyse: async (fen) => {
    if (fen === MATE_FEN) return [line('h5f7', 'Qxf7#', 100, { mate: 1 }), line('c4f7', 'Bxf7+', 70)];
    if (fen === SLIP_BEFORE) return [line('g1f3', 'Nf3', 60), line('b1c3', 'Nc3', 58)];
    // after Qh5, Black to move: the stub says Black is much better (so the move lost 40)
    return [line('g8f6', 'Nf6', 80)];
  },
  close: () => {},
};

describe('a game in progress: the facts', () => {
  it('refuses an illegal game sent by the browser', () => {
    expect(() => parsePlay({ ...MATE_GAME, moves: ['e2e4', 'e2e4'] })).toThrow(/not legal/);
    expect(() => parsePlay({ ...MATE_GAME, playerColor: 'green' })).toThrow();
  });

  it('looks as hard as the Play page setting asks, and a harder look answers an easier request', async () => {
    const asked: number[] = [];
    const counting: CoachEngine = { analyse: async (fen, nodes, multipv) => { asked.push(nodes); return engine.analyse(fen, nodes, multipv); }, close: () => {} };
    const game: PlayContext = { ...SLIP_GAME, moves: ['e2e4', 'e7e5', 'g1f3'] };
    await lastMoveFacts(counting, game, PLAY_CHECK_NODES.standard);
    expect(asked).toEqual([1_000_000, 1_000_000]);
    await lastMoveFacts(counting, game, PLAY_CHECK_NODES.fast);
    expect(asked).toHaveLength(2);
    expect(PLAY_CHECK_NODES.fast).toBe(300_000);
    expect(playCheckOf('fast')).toBe('fast');
    expect(playCheckOf(undefined)).toBe('standard');
    expect(playCheckOf('maximum')).toBe('standard');
  });

  it('looks at the position while he thinks: after his move only the look at the move itself is left', async () => {
    const asked: string[] = [];
    const counting: CoachEngine = { analyse: async (fen, nodes, multipv, only, maxMs) => { asked.push(`${fen.split(' ')[1]} ${multipv} ${maxMs}`); return engine.analyse(fen, nodes, multipv); }, close: () => {} };
    const game: PlayContext = { ...SLIP_GAME, moves: ['d2d4', 'd7d5', 'c1f4'] };
    const before = playLine(START, ['d2d4', 'd7d5']);
    const fen = before.ok ? before.moves[1].fenAfter : '';
    prepareLook(counting, fen);
    prepareLook(counting, fen); // the page asks again: one look is enough
    expect(asked).toEqual([`w 3 ${PLAY_LOOK_MS}`]);
    await lastMoveFacts(counting, game);
    expect(asked).toEqual([`w 3 ${PLAY_LOOK_MS}`, `b 1 ${PLAY_LOOK_MS}`]);
    expect(() => prepareLook(counting, 'not a position')).toThrow(PlayInputError);
  });

  it('a look that failed is asked again, and does not break the check', async () => {
    let n = 0;
    const flaky: CoachEngine = { analyse: async (fen, nodes, multipv) => { n++; if (n === 1) throw new Error('crash'); return engine.analyse(fen, nodes, multipv); }, close: () => {} };
    const before = playLine(START, ['c2c4', 'e7e5']);
    prepareLook(flaky, before.ok ? before.moves[1].fenAfter : '');
    await new Promise((r) => setTimeout(r, 0));
    expect((await lastMoveFacts(flaky, { ...SLIP_GAME, moves: ['c2c4', 'e7e5', 'b1c3'] })).san).toBe('Nc3');
    expect(n).toBe(3);
  });

  it('a look cut short by the clock never gives Brilliant or Great', async () => {
    // the bishop takes on h7: a real sacrifice, but at depth 8 nothing is proven
    const gift = 'r1bq1rk1/ppp2ppp/2n1p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8';
    const at = (depth: number): CoachEngine => ({
      analyse: async (fen) => (fen === gift
        ? [line('d3h7', 'Bxh7+', 80, { depth, pv: ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'] }), line('e1g1', 'O-O', 60, { depth, pv: ['e1g1', 'b4c3', 'b2c3'] })]
        : [line('g8h7', 'Kxh7', 20, { depth, pv: ['g8h7', 'f3g5', 'h7g8', 'd1h5', 'f8e8', 'h5h7', 'g8f8'] })]),
      close: () => {},
    });
    // the same moves, seen from a position with another move number, so neither answer comes from the other's memory
    const look = async (depth: number, black: string) => {
      const e = at(depth);
      const fen = gift.replace(/8$/, black);
      const moved: CoachEngine = { ...e, analyse: (f, nodes, multipv) => e.analyse(f === fen ? gift : f, nodes, multipv) };
      return (await lastMoveFacts(moved, { ...SLIP_GAME, startFen: fen, moves: ['d3h7'] })).special;
    };
    expect(await look(20, '9')).toBe('brilliant');
    expect(await look(8, '8')).toBeNull();
  });

  it('works out the loss and the kind of slip of the last move the player made', async () => {
    const f = await lastMoveFacts(engine, SLIP_GAME);
    expect(f.san).toBe('Qh5');
    expect(f.loss).toBe(40);
    expect(f.bestSan).toBe('Nf3');
    expect(f.theme).not.toBeNull();
    // the engine's best reply is the move that punishes the player's move (the coach's question asks for it)
    expect(f.punishUci).toBe('g8f6');
    expect(f.punishSan).toBe('Nf6');
  });

  it('sends the engine lines the reason is worked out from: his best moves and what follows, and their reply', async () => {
    const f = await lastMoveFacts(engine, SLIP_GAME);
    expect(f.lines).toEqual([{ uci: 'g1f3', win: 60, pv: ['g1f3'] }, { uci: 'b1c3', win: 58, pv: ['b1c3'] }]);
    expect(f.reply).toEqual(['g8f6']);
  });

  it('names a hung piece and an allowed mate from the board', () => {
    // 1. e4 e5 2. Nf3 d6?? is fine, but 2... Qg5 leaves the queen to the knight on f3
    const before = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(classifyTheme(before, 'd8g5', 'b8c6')).toBe('hung_piece');
    // 1. f3 e5 2. g4?? allows queen to h4, checkmate
    expect(classifyTheme('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', 'e2e3')).toBe('allowed_mate');
  });
});
