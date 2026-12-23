import { describe, expect, it } from 'vitest';
import { readPastedGame, type ReadGame } from './readPasted';

const ok = (r: ReadGame) => {
  if (!r.ok) throw new Error(`expected a game, got: ${r.message}`);
  return r.game;
};
const problem = (r: ReadGame) => {
  if (r.ok) throw new Error('expected a problem');
  return r.message;
};

const FULL = `[Event "Club night"]
[Site "Riyadh"]
[Date "2026.12.18"]
[White "Faisal"]
[Black "Omar"]
[Result "0-1"]
[TimeControl "600+5"]

1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} Nc6 {[%clk 0:09:41]} 3. Bc4 {[%clk 0:09:30]} Nd4 {[%clk 0:09:20]} 0-1`;

describe('pasting a game', () => {
  it('a full game (PGN): its moves, clocks, players, date, time control and result', () => {
    const g = ok(readPastedGame(FULL));
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4']);
    expect(g.moves.map((m) => m.clock)).toEqual([598, 595, 590, 581, 570, 560]);
    expect(g).toMatchObject({ white: 'Faisal', black: 'Omar', date: '2026-12-18', timeControl: '600+5', result: '0-1' });
    expect(g.moves[0]).toMatchObject({ uci: 'e2e4', fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' });
  });

  it('just the moves, with numbers', () => {
    const g = ok(readPastedGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'));
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(g.result).toBeUndefined();
    expect(g.white).toBeUndefined();
    expect(g.date).toBeUndefined();
  });

  it('just the moves, without numbers, or written close together', () => {
    expect(ok(readPastedGame('e4 e5 Nf3 Nc6')).moves).toHaveLength(4);
    expect(ok(readPastedGame('1.e4 e5 2.Nf3 Nc6 3.Bc4')).moves).toHaveLength(5);
  });

  it('castling written with zeros, small piece letters and piece symbols are read too', () => {
    expect(ok(readPastedGame('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6')).moves.at(-2)!.san).toBe('O-O');
    expect(ok(readPastedGame('1. e4 e5 2. nf3 nc6')).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(ok(readPastedGame('1. e4 e5 2. ♘f3 ♞c6')).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('comments, side lines and signs like ! and ? are left out', () => {
    expect(ok(readPastedGame('1. e4! e5?! 2. Nf3!! {a good move} (2. Bc4 Nf6) Nc6 $1')).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('a game from a set-up position starts there, and its moves keep their numbers', () => {
    const g = ok(readPastedGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"]\n\n30... Kd7 31. e4 Kd6 *'));
    expect(g.startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30');
    expect(g.moves.map((m) => m.san)).toEqual(['Kd7', 'e4', 'Kd6']);
    expect(g.result).toBeUndefined();
  });

  it('a move that is not possible is named, with its move number and side, in plain words', () => {
    expect(problem(readPastedGame('1. e4 e5 2. Nf3 Nc6 3. Nxe5 Nxe5 4. Nxe5'))).toBe('Move 4 for White, Nxe5, is not possible in this position.');
    expect(problem(readPastedGame('1. e4 e5 2. Nf3 Qxf3'))).toBe('Move 2 for Black, Qxf3, is not possible in this position.');
  });

  it('a bad move in a game from a set-up position gets that game\'s own move number', () => {
    expect(problem(readPastedGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"]\n\n30... Kd7 31. e5'))).toBe('Move 31 for White, e5, is not possible in this position.');
  });

  it('a word that is not a chess move at all says so', () => {
    expect(problem(readPastedGame('hello world'))).toBe('Move 1 for White, hello, is not a chess move.');
    expect(problem(readPastedGame('1. e4 e5 2. Nf3 Ke7 3. d4 Ke9'))).toBe('Move 3 for Black, Ke9, is not a chess move.');
  });

  it('nothing pasted, or no moves in it', () => {
    expect(problem(readPastedGame('   '))).toBe('Paste a game first.');
    expect(problem(readPastedGame('[White "a"]\n[Black "b"]'))).toBe('No moves were found. Paste the moves, like 1. e4 e5 2. Nf3.');
  });

  it('a starting position that is not valid', () => {
    expect(problem(readPastedGame('[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n1. e4'))).toBe('The starting position (FEN) in the game is not valid.');
  });
});

describe('the result, read from the game', () => {
  it('from the Result line', () => {
    expect(ok(readPastedGame(FULL)).result).toBe('0-1');
  });

  it('from the end of the moves', () => {
    expect(ok(readPastedGame('1. e4 e5 2. Nf3 Nc6 1-0')).result).toBe('1-0');
    expect(ok(readPastedGame('1. e4 e5 2. Nf3 Nc6 1/2-1/2')).result).toBe('1/2-1/2');
  });

  it('a "?" or "*" is no result', () => {
    expect(ok(readPastedGame('[White "?"]\n[Result "*"]\n\n1. e4 e5 *')).result).toBeUndefined();
    expect(ok(readPastedGame('[White "?"]\n[Result "*"]\n\n1. e4 e5 *')).white).toBeUndefined();
  });

  it('a checkmate on the board is a result even when none is written, and says how it ended', () => {
    const g = ok(readPastedGame('1. f3 e5 2. g4 Qh4#'));
    expect(g).toMatchObject({ result: '0-1', ended: 'checkmate' });
  });

  it('a stalemate on the board is a draw', () => {
    const g = ok(readPastedGame('[SetUp "1"]\n[FEN "7k/8/6Q1/8/8/8/8/K7 w - - 0 1"]\n\n1. Qf7'));
    expect(g).toMatchObject({ result: '1/2-1/2', ended: 'stalemate' });
  });

  it('a game that ends with play still going has no way it ended', () => {
    expect(ok(readPastedGame('1. e4 e5')).ended).toBeUndefined();
  });
});
