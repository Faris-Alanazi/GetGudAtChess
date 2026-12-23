import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { ALL_SQUARES } from './squares';
import { answerMs, liveStats } from './timing';
import { moveWords, pieceOf } from './words';
import { pickMove, positionFrom, randomPosition } from './moves';
import { buildSkill } from './skill';
import { dailyTotals, pieceTotals } from './stats';
import type { NotationAnswer } from './types';

/** A repeatable random source. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// Which square comes next: picker.test.ts.
describe('squares', () => {
  it('has the 64 squares', () => {
    expect(ALL_SQUARES).toHaveLength(64);
    expect(new Set(ALL_SQUARES).size).toBe(64);
  });
});

describe('timing', () => {
  it('counts from the prompt to the answer, in whole milliseconds', () => {
    expect(answerMs(1000, 2534.6)).toBe(1535);
  });
  it('never goes below zero, and caps a forgotten prompt at one minute', () => {
    expect(answerMs(2000, 1000)).toBe(0);
    expect(answerMs(0, 10 * 60_000)).toBe(60_000);
  });
  it('live: average of the last 20 right answers, misses and streak', () => {
    const a = (ms: number, ok: boolean): NotationAnswer => ({ mode: 'square', target: 'e4', side: 'white', ms, ok, at: 0 });
    const list = [a(5000, true), ...Array.from({ length: 20 }, () => a(1000, true)), a(3000, false), a(2000, true)];
    const s = liveStats(list);
    expect(s.misses).toBe(1);
    expect(s.streak).toBe(1);
    // the last 20 answers: 18 rights of 1000 ms, one miss, one right of 2000
    expect(s.avgMs).toBe(Math.round((18 * 1000 + 2000) / 19));
    expect(liveStats([]).avgMs).toBeNull();
  });
});

describe('a move in words', () => {
  it.each([
    ['Qd8', 'Queen to d8'],
    ['exd5', 'Pawn takes on d5'],
    ['Nxf7+', 'Knight takes on f7, check'],
    ['O-O', 'Castling short'],
    ['O-O-O', 'Castling long'],
    ['e8=Q', 'Pawn to e8, becomes a queen'],
    ['Rad1', 'Rook to d1'],
  ])('%s is "%s"', (san, words) => {
    expect(moveWords(san)).toBe(words);
  });
  it('knows the piece', () => {
    expect(pieceOf('Qd8')).toBe('queen');
    expect(pieceOf('exd5')).toBe('pawn');
    expect(pieceOf('O-O')).toBe('king');
    expect(pieceOf('e8=Q')).toBe('pawn');
  });
});

describe('positions and moves', () => {
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O *';
  it('picks a legal move in the position', () => {
    const rnd = seeded(3);
    for (let i = 0; i < 30; i++) {
      const fen = randomPosition([pgn], 'both', rnd);
      const mv = pickMove(fen, rnd);
      const c = new Chess(fen);
      expect(c.moves()).toContain(mv.san);
      const played = c.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
      expect(played.san).toBe(mv.san);
    }
  });
  it('gives the side asked for to move', () => {
    const rnd = seeded(11);
    for (let i = 0; i < 20; i++) {
      expect(new Chess(randomPosition([pgn], 'black', rnd)).turn()).toBe('b');
      expect(new Chess(randomPosition([pgn], 'white', rnd)).turn()).toBe('w');
    }
  });
  it('without games, still gives a playable position, for either side', () => {
    const fen = randomPosition([], 'white', seeded(1));
    expect(new Chess(fen).moves().length).toBeGreaterThan(0);
    // 12 random half-moves always leave White to move: Black once never got a position and the loop never ended
    expect(new Chess(randomPosition([], 'black', seeded(1))).turn()).toBe('b');
  });
  it('a broken game is skipped', () => {
    expect(positionFrom('1. e4 Zz9 *', 'both', seeded(2))).toBeNull();
  });
});

describe('totals', () => {
  const day1 = new Date(2026, 11, 18, 10).getTime();
  const day2 = new Date(2026, 11, 19, 22).getTime();
  const list: NotationAnswer[] = [
    { mode: 'square', target: 'e4', side: 'white', ms: 1000, ok: true, at: day1 },
    { mode: 'square', target: 'e4', side: 'white', ms: 3000, ok: true, at: day1 },
    { mode: 'square', target: 'h8', side: 'white', ms: 4000, ok: false, at: day1 },
    { mode: 'square', target: 'a1', side: 'black', ms: 500, ok: true, at: day2 },
    { mode: 'move', target: 'Qd8', side: 'black', ms: 2500, ok: true, at: day2, piece: 'queen' },
    { mode: 'move', target: 'e5', side: 'white', ms: 900, ok: true, at: day2, piece: 'pawn' },
  ];
  it('per day: average time of the right answers and the miss rate, oldest first', () => {
    expect(dailyTotals(list, 'square')).toEqual([
      { day: '2026-12-18', avgMs: 2000, missRate: 1 / 3, n: 3, misses: 1, timeouts: 0 },
      { day: '2026-12-19', avgMs: 500, missRate: 0, n: 1, misses: 0, timeouts: 0 },
    ]);
  });
  it('per square, for one side at the bottom: a miss is counted apart, never as a time', () => {
    const t = buildSkill(list, 'white').squares;
    expect(t.e4).toMatchObject({ n: 2, misses: 0 });
    expect(t.h8).toMatchObject({ avgMs: null, n: 1, misses: 1 });
    expect(t.a1.n).toBe(0);
    expect(buildSkill(list, 'black').squares.a1.avgMs).toBe(500);
  });
  it('per piece, slowest first', () => {
    expect(pieceTotals(list).map((p) => p.piece)).toEqual(['queen', 'pawn']);
  });
});
