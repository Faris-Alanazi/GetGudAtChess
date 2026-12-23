import { describe, expect, it } from 'vitest';
import { applyUci } from '../../rush/run';
import { fromPackRow, type PackRow } from '../../rush/pack';
import type { RushPuzzle } from '../../rush/types';
import { answerOf, beginFind, findMove, findResult, gameOf, hintSquare, showAnswer, tickFind, waitFind, type FindPlay } from './find';

// Two rooks on the first row; Black's king walks into the corner. Ra8 and Rb8 both give checkmate.
const MATE_ROW: PackRow = ['m1', '6k1/6pp/8/8/8/8/8/RR4K1 b - - 0 1', 'g8h8 a1a8', 900, 'mateIn1 backRankMate'];
// A pawn on b7 makes a queen; then a check on b4.
const PROMO_ROW: PackRow = ['p1', '8/1P6/8/8/8/8/k7/7K b - - 0 1', 'a2a3 b7b8q a3a4 b8b4', 700, 'promotion'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OWN: RushPuzzle = {
  id: 'own:g:1', source: 'own', fen: START, solution: ['e2e4'], accepted: ['e2e4', 'd2d4'], rating: 1000, themes: ['defence'],
  cause: 'hung_piece', gameId: 'g', ply: 1, playedSan: 'a4',
};
const mate = fromPackRow(MATE_ROW)!;
const promo = fromPackRow(PROMO_ROW)!;

/** To his turn, at 1000 ms. */
const ready = (p: RushPuzzle): FindPlay => {
  const s = beginFind(p, 600);
  return s.phase === 'lead' ? tickFind(s, 1000) : { ...s, since: 1000 };
};

describe('find the move', () => {
  it('plays their move first, then it is his turn and his time begins', () => {
    const s = beginFind(mate, 0);
    expect(s).toMatchObject({ phase: 'lead', fen: mate.lead!.fen });
    expect(waitFind(s)).toBeGreaterThan(0);
    expect(findMove(s, 'a1a8', 10)).toBe(s);
    const t = tickFind(s, 400);
    expect(t).toMatchObject({ phase: 'solve', fen: mate.fen, last: 'g8h8', since: 400 });
    expect(waitFind(t)).toBeNull();
  });

  it('a position with no move before it is his turn at once', () => {
    expect(beginFind(OWN, 70)).toMatchObject({ phase: 'solve', fen: START, since: 70 });
  });

  it('the right move ends it, with his own time', () => {
    const s = findMove(ready(mate), 'a1a8', 3500);
    expect(s).toMatchObject({ phase: 'over', end: 'solved', last: 'a1a8', moves: ['a1a8'] });
    expect(findResult(s)).toEqual({ ok: true, ms: 2500 });
  });

  it('another checkmate is just as right', () => {
    expect(findResult(findMove(ready(mate), 'b1b8', 1100))).toEqual({ ok: true, ms: 100 });
  });

  it('a wrong move is judged at once: it stays on the board for a moment, then the answer is out', () => {
    const s = findMove(ready(mate), 'a1a7', 1500);
    expect(s).toMatchObject({ phase: 'mark', end: 'missed', tried: 'a1a7', last: 'a1a7', fen: applyUci(mate.fen, 'a1a7')!.fen });
    expect(findResult(s)).toEqual({ ok: false, ms: 500, played: 'a1a7' });
    expect(findMove(s, 'a1a8', 1600)).toBe(s);
    expect(tickFind(s, 2300).phase).toBe('over');
  });

  it('a longer puzzle goes on after their answer; his time runs through', () => {
    let s = findMove(ready(promo), 'b7b8q', 2000);
    expect(s).toMatchObject({ phase: 'reply', moves: ['b7b8q'] });
    expect(findResult(s)).toBeNull();
    s = tickFind(s, 2450);
    expect(s).toMatchObject({ phase: 'solve', moves: ['b7b8q', 'a3a4'], last: 'a3a4', since: 1000 });
    s = findMove(s, 'b8b4', 4000);
    expect(s).toMatchObject({ phase: 'over', end: 'solved' });
    expect(findResult(s)).toEqual({ ok: true, ms: 3000 });
  });

  it('a pawn on the last row must become the right piece', () => {
    expect(findMove(ready(promo), 'b7b8n', 1100).end).toBe('missed');
  });

  it('a move that is not legal changes nothing', () => {
    const s = ready(OWN);
    expect(findMove(s, 'e2e5', 1100)).toBe(s);
  });

  it('a hint names the piece that moves, and the puzzle then counts as not solved', () => {
    const s = ready(promo);
    expect(hintSquare(s)).toBeNull();
    const h: FindPlay = { ...s, hint: true };
    expect(hintSquare(h)).toBe('b7');
    const later = tickFind(findMove(h, 'b7b8q', 1200), 1700);
    expect(hintSquare(later)).toBe('b8');
    const end = findMove(later, 'b8b4', 2000);
    expect(hintSquare(end)).toBeNull();
    expect(findResult(end)).toEqual({ ok: false, ms: 1000, hint: true });
  });

  it('"Show the answer" ends it, not solved, with no wrong move of his', () => {
    const s = showAnswer(ready(mate), 1800);
    expect(s).toMatchObject({ phase: 'over', end: 'shown', fen: mate.fen });
    expect(findResult(s)).toEqual({ ok: false, ms: 800 });
    expect(showAnswer(beginFind(mate, 0), 10).phase).toBe('lead');
  });
});

describe('the answer on the study board', () => {
  it('solved: the board stays on his move, with their first move and the whole line around it', () => {
    let s = findMove(ready(promo), 'b7b8q', 2000);
    s = findMove(tickFind(s, 2450), 'b8b4', 3000);
    expect(answerOf(s)).toMatchObject({ startFen: promo.lead!.fen, line: ['a2a3', 'b7b8q', 'a3a4', 'b8b4'], base: 3, at: 4, right: 'b8b4' });
  });

  it('missed: the board goes back to the position he had to solve', () => {
    let s = tickFind(findMove(ready(promo), 'b7b8q', 2000), 2450);
    s = tickFind(findMove(s, 'b8b1', 3000), 3800);
    expect(answerOf(s)).toMatchObject({ line: ['a2a3', 'b7b8q', 'a3a4', 'b8b4'], base: 3, at: 3, right: 'b8b4' });
  });

  it('another checkmate than the saved one: the line is what he played', () => {
    const s = findMove(ready(mate), 'b1b8', 1500);
    expect(answerOf(s)).toMatchObject({ line: ['g8h8', 'b1b8'], at: 2, right: 'b1b8' });
  });

  it('a position of his own: the engine\'s line goes on from the right move, up to his third move', () => {
    const pv = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3'];
    const missed = tickFind(findMove(ready(OWN), 'a2a4', 1500), 2300);
    expect(answerOf(missed, pv)).toMatchObject({ startFen: START, line: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'], base: 0, at: 0, right: 'e2e4' });
    // a good move that is not the engine's first: only his own move, and the best one is named beside it
    const good = findMove(ready(OWN), 'd2d4', 1500);
    expect(answerOf(good, pv)).toMatchObject({ line: ['d2d4'], at: 1, right: 'd2d4', better: 'e2e4' });
    expect(answerOf(findMove(ready(OWN), 'e2e4', 1500), pv).better).toBeUndefined();
  });

  it('the same position as it went in his game: his move, and their answer when it is known', () => {
    expect(gameOf(OWN, undefined)).toEqual({ startFen: START, line: ['a2a4'] });
    expect(gameOf(OWN, ['e7e5'])).toEqual({ startFen: START, line: ['a2a4', 'e7e5'] });
    expect(gameOf({ ...OWN, playedSan: undefined }, ['e7e5'])).toBeNull();
    expect(gameOf(mate, undefined)).toBeNull();
  });
});
