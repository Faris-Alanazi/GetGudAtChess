import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { Color } from '../contracts/types';
import {
  anyMove, gameMoves, MOVE_NO_REPEAT, moveBlackShare, pickMoveTarget, pieceNeeds, positionKey, samplePool, UNTARGETED,
  type MoveCandidate, type MoveNeeds, type MovePrompt, type RecentMove,
} from './movePicker';
import type { NotationAnswer } from './types';

/** A repeatable random source (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A game of random legal moves, as a PGN. */
function randomGame(rnd: () => number, plies = 70): string {
  const c = new Chess();
  for (let i = 0; i < plies && !c.isGameOver(); i++) {
    const ms = c.moves();
    c.move(ms[Math.floor(rnd() * ms.length)]);
  }
  return c.pgn();
}

const rndGames = seeded(42);
const games = Array.from({ length: 40 }, () => randomGame(rndGames));
const pool = games.flatMap(gameMoves);

/** Prompts one after another, as the drill asks them. */
function run(count: number, needs: MoveNeeds | undefined, seed: number, from: MoveCandidate[] = pool) {
  const rnd = seeded(seed);
  const recent: RecentMove[] = [];
  const log: MovePrompt[] = [];
  for (let i = 0; i < count; i++) {
    const side: Color = i % 2 ? 'black' : 'white';
    const p = pickMoveTarget({ pool: from, side, recent, needs, rnd }) ?? anyMove([], side, recent, rnd);
    recent.push({ fen: p.fen, san: p.move.san, piece: p.piece });
    log.push(p);
  }
  return log;
}

describe('Play the move: the moves he played', () => {
  it('takes each move of a game from its 7th half-move on, with the position before it', () => {
    const moves = gameMoves('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O *');
    expect(moves.map((m) => m.san)).toEqual(['Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O']);
    expect(moves[0]).toMatchObject({ from: 'b5', to: 'a4', piece: 'bishop', side: 'white' });
    expect(moves[9]).toMatchObject({ piece: 'king', side: 'black' });
    for (const m of moves) expect(new Chess(m.fen).move({ from: m.from, to: m.to, promotion: m.promotion }).san).toBe(m.san);
    expect(gameMoves('1. e4 Zz9 *')).toEqual([]);
  });

  it('draws from a few games at a time', () => {
    const seen: string[] = [];
    const got = samplePool(games, (g) => { seen.push(g); return gameMoves(g); }, 5, seeded(1));
    expect(new Set(seen).size).toBe(5);
    expect(got.length).toBeGreaterThan(100);
    expect(samplePool(games.slice(0, 3), gameMoves, 5, seeded(1))).toHaveLength(games.slice(0, 3).flatMap(gameMoves).length);
  });

  it('every prompt is a move he played, at that point of the game', () => {
    const played = new Set(pool.map((m) => `${positionKey(m.fen)}|${m.san}`));
    const log = run(300, undefined, 3);
    expect(log.every((p) => p.reason !== 'any' && played.has(`${positionKey(p.fen)}|${p.move.san}`))).toBe(true);
    for (const p of log.slice(0, 50)) expect(new Chess(p.fen).move({ from: p.move.from, to: p.move.to, promotion: p.move.promotion }).san).toBe(p.move.san);
  });

  it('no position and no move twice within 20 prompts, and never 3 in a row with the same piece', () => {
    const log = run(1_000, undefined, 5);
    const twice = log.filter((p, i) => log.slice(Math.max(0, i - MOVE_NO_REPEAT), i)
      .some((q) => positionKey(q.fen) === positionKey(p.fen) || q.move.san === p.move.san));
    expect(twice).toEqual([]);
    const threeInARow = log.filter((p, i) => i >= 2 && log[i - 1].piece === p.piece && log[i - 2].piece === p.piece);
    expect(threeInARow).toEqual([]);
  });

  it('never a position with only one legal move', () => {
    // White's king is in check from the rook and has one move, Kb1; the picker is told b1 is his weakest square
    const only: MoveCandidate = { fen: 'r7/8/8/8/8/2k5/8/K7 w - - 0 1', san: 'Kb1', from: 'a1', to: 'b1', piece: 'king', side: 'white' };
    expect(new Chess(only.fen).moves()).toEqual(['Kb1']);
    const needs: MoveNeeds = { square: (sq) => (sq === 'b1' ? 100 : 0), piece: () => 0 };
    const rnd = seeded(7);
    for (let i = 0; i < 100; i++) expect(pickMoveTarget({ pool: [only, ...pool], side: 'white', recent: [], needs, rnd })?.move.san).not.toBe('Kb1');
    expect(pickMoveTarget({ pool: [only], side: 'white', recent: [], rnd })).toBeNull();
  });

  it('leans on his weak squares: targeted moves land on them more often than untargeted ones', () => {
    const weak = new Set(['a3', 'h3', 'c6', 'f6', 'b5', 'g4', 'd2', 'e7']);
    const needs: MoveNeeds = { square: (sq) => (weak.has(sq) ? 4.5 : 0), piece: () => 0 };
    const log = run(3_000, needs, 9);
    const share = (list: MovePrompt[]) => list.filter((p) => weak.has(p.move.from) || weak.has(p.move.to)).length / list.length;
    const targeted = log.filter((p) => p.reason === 'targeted'), untargeted = log.filter((p) => p.reason === 'untargeted');
    console.info(`[moves] on a weak square: targeted ${(100 * share(targeted)).toFixed(0)}%, untargeted ${(100 * share(untargeted)).toFixed(0)}%; untargeted share ${(100 * untargeted.length / log.length).toFixed(0)}%`);
    expect(share(targeted)).toBeGreaterThan(1.5 * share(untargeted));
    // about 40% untargeted, for variety
    expect(untargeted.length / log.length).toBeGreaterThan(UNTARGETED - 0.05);
    expect(untargeted.length / log.length).toBeLessThan(UNTARGETED + 0.05);
  });

  it('leans on his slowest pieces', () => {
    const needs: MoveNeeds = { square: () => 0, piece: (p) => (p === 'knight' ? 6 : 0) };
    const log = run(2_000, needs, 13);
    const knights = (list: MovePrompt[]) => list.filter((p) => p.piece === 'knight').length / list.length;
    expect(knights(log.filter((p) => p.reason === 'targeted'))).toBeGreaterThan(1.5 * knights(log.filter((p) => p.reason === 'untargeted')));
  });

  it('without games, still a legal move in a position with a choice', () => {
    const p = anyMove([], 'black', [], seeded(17));
    const c = new Chess(p.fen);
    expect(c.turn()).toBe('b');
    expect(c.moves().length).toBeGreaterThan(1);
    expect(c.moves()).toContain(p.move.san);
  });
});

describe('Play the move: what he needs', () => {
  const mv = (piece: 'knight' | 'pawn' | 'queen', ms: number, ok = true, side: Color = 'white'): NotationAnswer =>
    ({ mode: 'move', target: 'x', side, ms, ok, at: 0, piece });

  it('a slow piece and a piece he misses need practice; a piece with few answers does not count yet', () => {
    const list = [
      ...Array.from({ length: 5 }, () => mv('knight', 2000)),
      ...Array.from({ length: 5 }, () => mv('pawn', 1000)),
      ...Array.from({ length: 4 }, () => mv('queen', 1000)), mv('queen', 1000, false),
    ];
    const need = pieceNeeds(list, 'white');
    expect(need('knight')).toBeGreaterThan(1);
    expect(need('pawn')).toBe(0);
    expect(need('queen')).toBeGreaterThan(0);
    expect(pieceNeeds(list.slice(0, 2), 'white')('knight')).toBe(0);
    expect(pieceNeeds(list, 'black')('knight')).toBe(0);
  });

  it('Both: the side slower at moves gets more of them', () => {
    const list = [...Array.from({ length: 20 }, () => mv('pawn', 1000)), ...Array.from({ length: 20 }, () => mv('pawn', 1600, true, 'black'))];
    expect(moveBlackShare(list)).toBeGreaterThan(0.65);
    expect(moveBlackShare(list.slice(0, 25))).toBe(0.5);
  });
});
