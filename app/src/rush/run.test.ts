import { describe, expect, it } from 'vitest';
import { fromPackRow, type PackRow } from './pack';
import {
  answerArrows, answerSteps, applySan, applyUci, bestFor, gameSteps, lineFacts, moveWords, playMove, reachedRating, startRun, toRun, type RunState,
} from './run';
import type { RushPuzzle, RushRun } from './types';

// Two rooks on the first row; Black's king walks into the corner. Ra8 and Rb8 both give checkmate.
const MATE_ROW: PackRow = ['m1', '6k1/6pp/8/8/8/8/8/RR4K1 b - - 0 1', 'g8h8 a1a8', 900, 'mateIn1 backRankMate'];
// A pawn on b7 makes a queen; then a check on b4.
const PROMO_ROW: PackRow = ['p1', '8/1P6/8/8/8/8/k7/7K b - - 0 1', 'a2a3 b7b8q a3a4 b8b4', 700, 'promotion'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OWN: RushPuzzle = { id: 'own:g:1', source: 'own', fen: START, solution: ['e2e4'], accepted: ['e2e4', 'd2d4'], rating: 1000, themes: ['other'], cause: 'quiet_mistake' };

const mate = fromPackRow(MATE_ROW)!;
const promo = fromPackRow(PROMO_ROW)!;

/** The run with this puzzle on the board. */
const setPuzzle = (s: RunState, puzzle: RushPuzzle, since: number): RunState => ({ ...s, current: { puzzle, step: 0, fen: puzzle.fen, since } });

describe('a rush run', () => {
  it('starts with the clock of its mode', () => {
    expect(startRun('clock5', [], 1000).endsAt).toBe(301_000);
    expect(startRun('clock3', [], 1000).endsAt).toBe(181_000);
    expect(startRun('noclock', ['hung_piece'], 1000)).toMatchObject({ endsAt: null, focus: ['hung_piece'], score: 0, strikes: 0, over: false, current: null });
  });

  it('own position: any accepted move is right', () => {
    const s = setPuzzle(startRun('noclock', [], 0), OWN, 10);
    const r = playMove(s, 'd2d4', 510);
    expect(r.result).toBe('solved');
    expect(r.state.score).toBe(1);
    expect(r.state.current).toBeNull();
    expect(r.state.items[0]).toMatchObject({ puzzleId: 'own:g:1', ok: true, ms: 500 });
    expect(r.state.items[0].played).toBeUndefined();
  });

  it('a mating move that is not the stored one still counts (review focus 3)', () => {
    const s = setPuzzle(startRun('noclock', [], 0), mate, 0);
    expect(playMove(s, 'a1a8', 1).result).toBe('solved');
    expect(playMove(s, 'b1b8', 1).result).toBe('solved');
    expect(playMove(s, 'a1a7', 1).result).toBe('wrong');
  });

  it('a promotion compares the whole move, piece included (review focus 4)', () => {
    const s = setPuzzle(startRun('noclock', [], 0), promo, 0);
    expect(playMove(s, 'b7b8n', 1).result).toBe('wrong');
    expect(playMove(s, 'b7b8r', 1).result).toBe('wrong');
    expect(playMove(s, 'b7b8', 1).result).toBe('wrong');
    const r = playMove(s, 'b7b8q', 1);
    expect(r.result).toBe('continue');
    expect(r.reply).toBe('a3a4');
    expect(r.state.current!.step).toBe(2);
    expect(r.state.current!.fen).toBe(answerSteps(promo.fen, promo.solution)[2].fen);
    const last = playMove(r.state, 'b8b4', 2);
    expect(last.result).toBe('solved');
    expect(last.state.score).toBe(1);
  });

  it('a wrong move is a strike, recorded with the move played; three strikes end the run', () => {
    let s = startRun('noclock', [], 0);
    for (let i = 1; i <= 3; i++) {
      s = setPuzzle(s, mate, i * 100);
      const r = playMove(s, 'h2h4', i * 100 + 40);
      expect(r.result).toBe('wrong');
      s = r.state;
      expect(s.strikes).toBe(i);
      expect(s.current).toBeNull();
      expect(s.over).toBe(i === 3);
    }
    expect(s.items.map((it) => [it.ok, it.played, it.ms])).toEqual([[false, 'h2h4', 40], [false, 'h2h4', 40], [false, 'h2h4', 40]]);
    expect(s.items[0]).toMatchObject({ fen: mate.fen, solution: ['a1a8'], themes: ['mate1', 'backRank'], rating: 900, source: 'lichess' });
    // over: nothing more is judged
    expect(playMove(setPuzzle(s, mate, 999), 'a1a8', 1000).state.score).toBe(0);
  });

  it('an illegal move is wrong', () => {
    const s = setPuzzle(startRun('noclock', [], 0), OWN, 0);
    expect(playMove(s, 'e2e5', 1).result).toBe('wrong');
  });

  it('is saved with the agreed id, and never as longer than its clock', () => {
    const s = playMove(setPuzzle(startRun('clock3', ['missed_shot'], 5000), mate, 5000), 'a1a8', 6000).state;
    const run = toRun(s, 190_000);
    expect(run).toMatchObject({ id: 'rush-5000', at: 5000, mode: 'clock3', focus: ['missed_shot'], score: 1, strikes: 0, ms: 180_000 });
    expect(run.items).toHaveLength(1);
  });

  it('steps through an answer', () => {
    const steps = answerSteps(promo.fen, promo.solution);
    expect(steps).toHaveLength(4);
    expect(steps[1]).toMatchObject({ uci: 'b7b8q', san: 'b8=Q' });
  });

  it('says a move in plain words with both squares', () => {
    expect(moveWords(START, 'g1f3')).toBe('knight from g1 to f3');
    expect(moveWords(promo.fen, 'b7b8q')).toBe('pawn from b7 to b8, becomes a queen');
    expect(moveWords(mate.fen, 'a1a8')).toBe('rook from a1 to a8, checkmate');
    expect(moveWords('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('king from e1 to g1, castling short');
    expect(moveWords('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5')).toBe('pawn from e4 takes the pawn on d5');
  });

  it('keeps a best for each clock: they are not the same race', () => {
    const run = (at: number, score: number, mode: RushRun['mode']): RushRun => ({ id: `rush-${at}`, at, mode, focus: [], score, strikes: 3, ms: 1, items: [], start: 800 });
    const runs = [run(1, 9, 'clock5'), run(2, 8, 'clock5'), run(3, 16, 'noclock')];
    expect(bestFor(runs, 'clock5')).toBe(9);
    expect(bestFor(runs, 'noclock')).toBe(16);
    expect(bestFor(runs, 'clock3')).toBe(0);
  });

  it('never compares a run from before the new rules with one from after them', () => {
    // the old runs all began at 600 with his own positions mixed in, whatever his level: another race
    const old: RushRun = { id: 'rush-1', at: 1, mode: 'clock5', focus: [], score: 16, strikes: 3, ms: 1, items: [] };
    const fresh: RushRun = { ...old, id: 'rush-2', at: 2, score: 7, start: 850 };
    expect(bestFor([old], 'clock5')).toBe(0);
    expect(bestFor([old, fresh], 'clock5')).toBe(7);
  });

  it('says how hard the puzzles were that a run got to', () => {
    const run: RushRun = { id: 'rush-2', at: 2, mode: 'clock5', focus: [], score: 10, strikes: 3, ms: 1, items: [], start: 850 };
    expect(reachedRating(run)).toBe(1200);
    expect(reachedRating({ ...run, start: undefined })).toBeNull();
  });
});

describe('the answer in plain words', () => {
  it('names what is taken, castling and taking in passing', () => {
    expect(moveWords('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toBe('pawn from e5 takes the pawn on d5 in passing and lands on d6');
    expect(moveWords('3rk3/8/8/8/8/8/8/3RK3 w - - 0 1', 'd1d8')).toBe('rook from d1 takes the rook on d8, check');
    expect(moveWords('r3k3/8/8/8/8/8/8/4K3 b q - 0 1', 'e8c8')).toBe('king from e8 to c8, castling long');
    // castling that gives check: the rook lands on f1 and looks down the f-file at the king on f8
    expect(moveWords('5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('king from e1 to g1, castling short, check');
  });

  it('reads a short move (san) on a position', () => {
    expect(applySan(START, 'Nf3')).toMatchObject({ uci: 'g1f3' });
    expect(applySan(START, 'Qh5')).toBeNull();
    expect(applySan('8/1P6/8/8/8/k7/8/7K w - - 0 1', 'b8=Q')).toMatchObject({ uci: 'b7b8q' });
  });

  it('states what a line takes, and nothing more', () => {
    expect(lineFacts(mate.fen, mate.solution)).toEqual({ youTake: [], theyTake: [], youPromote: [], mate: true });
    expect(lineFacts(promo.fen, promo.solution)).toEqual({ youTake: [], theyTake: [], youPromote: ['queen'], mate: false });
    expect(lineFacts('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', ['e4d5'])).toEqual({ youTake: ['pawn'], theyTake: [], youPromote: [], mate: false });
    expect(lineFacts('3rk3/8/8/8/8/8/8/3RK3 w - - 0 1', ['d1d8', 'e8d8'])).toEqual({ youTake: ['rook'], theyTake: ['rook'], youPromote: [], mate: false });
    // a quiet line, and a line that cannot be played: nothing is claimed
    const nothing = { youTake: [], theyTake: [], youPromote: [], mate: false };
    expect(lineFacts(START, ['e2e4', 'e7e5'])).toEqual(nothing);
    expect(lineFacts(START, ['e2e5'])).toEqual(nothing);
    expect(lineFacts('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', ['e4d5', 'a1a9'])).toEqual(nothing);
    // their checkmate at the end of a line is not "it ends in checkmate" for the player
    expect(lineFacts('6k1/5ppp/8/8/8/8/5PPP/r5K1 w - - 0 1', []).mate).toBe(false);
  });
});

describe('the player\'s own game, shown on the board', () => {
  it('steps through the game: the start, the move the player played, the answer they had', () => {
    const steps = gameSteps(START, 'a4', ['e7e5', 'g1f3'])!;
    expect(steps.map((s) => s.uci)).toEqual([undefined, 'a2a4', 'e7e5']);
    expect(steps[0].fen).toBe(START);
    expect(steps[2].fen.split(' ')[1]).toBe('w');
  });

  it('shows only the player\'s move when their answer is not known or cannot be played', () => {
    expect(gameSteps(START, 'a4', undefined)!.map((s) => s.uci)).toEqual([undefined, 'a2a4']);
    expect(gameSteps(START, 'a4', ['e2e4'])!.map((s) => s.uci)).toEqual([undefined, 'a2a4']);
  });

  it('has nothing to show when the game move is missing or cannot be read', () => {
    expect(gameSteps(START, undefined, ['e7e5'])).toBeNull();
    expect(gameSteps(START, 'Qh5', ['e7e5'])).toBeNull();
  });

  it('on the start: the right move green, the player\'s try red, the player\'s game move orange', () => {
    expect(answerArrows({ base: START, shown: START, ply: 0, right: 'e2e4', tried: 'h2h4', game: 'a2a4' })).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'h2', dest: 'h4', brush: 'red' }, { orig: 'a2', dest: 'a4', brush: 'orange' },
    ]);
  });

  it('a try that is also the player\'s game move is drawn once, in red', () => {
    expect(answerArrows({ base: START, shown: START, ply: 0, right: 'e2e4', tried: 'a2a4', game: 'a2a4' })).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'a2', dest: 'a4', brush: 'red' },
    ]);
  });

  it('a try that is the right move is not drawn in red', () => {
    expect(answerArrows({ base: START, shown: START, ply: 0, right: 'e2e4', tried: 'e2e4' })).toEqual([{ orig: 'e2', dest: 'e4', brush: 'green' }]);
  });

  it('after a right answer the game move still shows beside the move on the board', () => {
    const after = applyUci(START, 'e2e4')!.fen;
    expect(answerArrows({ base: START, shown: after, ply: 1, right: 'e2e4', game: 'a2a4' })).toEqual([{ orig: 'a2', dest: 'a4', brush: 'orange' }]);
  });

  it('but not when the piece of the game move has just moved away', () => {
    const after = applyUci(START, 'g1f3')!.fen;
    expect(answerArrows({ base: START, shown: after, ply: 1, right: 'g1f3', game: 'g1h3' })).toEqual([]);
  });

  it('and not when the right move landed on the square the game move went to', () => {
    // knight to f3 is right; in the game the g-pawn... no: the other knight route. Rook lift example: both moves end on d4.
    const fen = '4k3/8/8/8/8/2N5/8/3RK3 w - - 0 1';
    const after = applyUci(fen, 'd1d4')!.fen;
    expect(answerArrows({ base: fen, shown: after, ply: 1, right: 'd1d4', game: 'c3d5' })).toEqual([{ orig: 'c3', dest: 'd5', brush: 'orange' }]);
    const after2 = applyUci(fen, 'd1d5')!.fen;
    expect(answerArrows({ base: fen, shown: after2, ply: 1, right: 'd1d5', game: 'c3d5' })).toEqual([]);
  });

  it('a good move that was not the best: the best is drawn green beside it', () => {
    const after = applyUci(START, 'h2h4')!.fen;
    expect(answerArrows({ base: START, shown: after, ply: 1, better: 'e2e4', game: 'a2a4' })).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'a2', dest: 'a4', brush: 'orange' },
    ]);
  });

  it('but the best is not drawn when the piece it needs has just moved', () => {
    const after = applyUci(START, 'g1h3')!.fen;
    expect(answerArrows({ base: START, shown: after, ply: 1, better: 'g1f3' })).toEqual([]);
  });

  it('nothing on the later steps of a line', () => {
    const later = answerSteps(START, ['e2e4', 'e7e5', 'g1f3'])[3].fen;
    expect(answerArrows({ base: START, shown: later, ply: 3, right: 'e2e4', tried: 'h2h4', game: 'a2a4' })).toEqual([]);
  });
});
