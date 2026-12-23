import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../contracts/types';
import { nullMoveFen } from '../core/board';
import { winPercent } from '../core/win';
import { explainWhy, type Look } from './why';
import { inputFromMoves } from './views';

const line = (uci: string, san: string, s: { cp?: number; mate?: number }, pv: string[] = [uci]): EngineLine => ({ uci, san, ...s, win: winPercent(s.cp, s.mate), pv, depth: 20 });
const fake = (book: Record<string, EngineLine[]>): Look => async (fen) => book[fen] ?? [];
const after = (fen: string, uci: string) => { const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return c.fen(); };

describe('each line has its own board', () => {
  it('the played move\'s line is shown after that move, with their reply in red; the best move before it, in green', async () => {
    const fen = '4k3/8/2n5/8/8/8/8/1Q2K3 w - - 0 1';
    const why = await explainWhy({ fen, played: 'b1b4' }, fake({
      [fen]: [line('b1b7', 'Qb7', { cp: 600 }, ['b1b7', 'c6e5'])],
      [after(fen, 'b1b4')]: [line('c6b4', 'Nxb4', { cp: 300 }, ['c6b4', 'e1d2'])],
    }));
    expect(why?.views).toEqual([
      { on: 'afterPlayed', fen: after(fen, 'b1b4'), arrows: [{ from: 'c6', to: 'b4', tone: 'red', on: 'afterPlayed' }] },
      { on: 'before', fen, arrows: [{ from: 'b1', to: 'b7', tone: 'green', on: 'before' }] },
    ]);
  });
  it('a stopped threat is drawn with the best move; a threat it makes is drawn after the best move, in blue', async () => {
    const f = '4k3/7p/8/3p4/4N3/8/8/R3K3 w - - 0 1';
    const b = after(f, 'a1a7');
    const why = await explainWhy({ fen: f }, fake({
      [f]: [line('a1a7', 'Ra7', { cp: 300 }, ['a1a7', 'h7h5'])],
      [nullMoveFen(f)!]: [line('d5e4', 'dxe4', { cp: 300 }, ['d5e4', 'e1e2'])],
      [after(b, 'd5e4')]: [line('e1e2', 'Ke2', { cp: 300 }, ['e1e2'])],
      [nullMoveFen(b)!]: [line('a7h7', 'Rxh7', { cp: 900 }, ['a7h7', 'e8d8'])],
    }));
    expect(why?.lines.map((l) => l.text)).toEqual(['Ra7 stops their dxe4, which would win a knight.', 'It also threatens Rxh7, winning a pawn.']);
    expect(why?.views[0].arrows.map((a) => a.tone)).toEqual(['green', 'red']);
    expect(why?.views[1]).toEqual({ on: 'afterBest', fen: b, arrows: [{ from: 'a7', to: 'h7', tone: 'blue', on: 'afterBest' }] });
  });
});

describe('the input from a list of moves', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const e4 = after(start, 'e2e4');
  const e5 = after(e4, 'e7e5');
  const steps = [{ uci: 'e2e4', fen: e4 }, { uci: 'e7e5', fen: e5 }];
  it('no moves yet: the position itself', () => {
    expect(inputFromMoves(start, [], 'white')).toEqual({ fen: start, mine: true });
  });
  it('after his move: that move, from the position before it; after theirs: the position he faces (his questions)', () => {
    expect(inputFromMoves(start, steps, 'white')).toEqual({ fen: steps[1].fen, turn: true, prev: { fen: e4, uci: 'e7e5' } });
    expect(inputFromMoves(start, steps.slice(0, 1), 'white')).toEqual({ fen: start, played: 'e2e4', mine: true });
  });
});

describe('saved analysis is used first', () => {
  it('a position seeded with saved lines is never searched again', async () => {
    const { cachedLook } = await import('./why');
    const fen = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1';
    const asked: string[] = [];
    const look = cachedLook(async (f) => { asked.push(f); return []; }, [{ fen, lines: [line('f3e5', 'Nxe5', { cp: 300 }, ['f3e5', 'e8e7'])], o: { nodes: 1_000_000, multipv: 3 } }]);
    const why = await explainWhy({ fen }, look, { nodes: 500_000 });
    expect(why?.lines[0].text).toBe('Nxe5 wins a knight.');
    expect(asked).not.toContain(fen);
  });
});

// Found in a review: on the analysis board, with no move played and the other side to move,
// "Why?" explained THEIR best move under his questions ("Chance? Nxe5 wins a knight." was their win).
describe('never their tactics under his questions', () => {
  it('no move yet and the other side to move: nothing to explain', () => {
    const blackToMove = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(inputFromMoves(blackToMove, [], 'white')).toBeNull();
    expect(inputFromMoves(blackToMove, [], 'black')).toEqual({ fen: blackToMove, mine: true });
  });
  it('their only move ended the game: nothing to explain', () => {
    const before = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2';
    const mated = new Chess(before);
    mated.move('Qh4#');
    expect(inputFromMoves(before, [{ uci: 'd8h4', fen: mated.fen() }], 'white')).toBeNull();
  });
});
