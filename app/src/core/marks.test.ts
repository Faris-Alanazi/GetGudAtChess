// The Brilliant / Great / Miss rules of the grading study: the mate-aware value, the two kinds of Miss, the new Great exclusions, Brilliant inside a winning
// attack, the "keeps the win" test in won positions, and the plain words that explain each mark.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { EngineLine, MoveRecord } from '../contracts/types';
import { judgeSpecial, specialOf, type SpecialInput } from './special';
import { markReason, marksOf, missOf, replyTakesPiece } from './marks';
import { lineValue, winPercent } from './win';

/** Plays a line and fails loudly if a move in it is not legal (so a typo in a test line cannot hide). */
function legal(fen: string, moves: string[]): string {
  const c = new Chess(fen);
  for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.slice(4) || undefined });
  return c.fen();
}
const legalCount = (fen: string) => new Chess(fen).moves().length;
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// The classic bishop sacrifice on h7 (also in special.test.ts).
const GIFT = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';
const GIFT_LINE = ['g8h7', 'f3g5', 'h7g8', 'd1h5'];
const GIFT_ALT = ['e1g1', 'c7c5'];

describe('lineValue: a forced mate always beats every non-mate (decisions §1)', () => {
  it('mate for the side to move: 100 - 2n/100, and a shorter mate is worth more', () => {
    expect(lineValue({ mate: 1 })).toBeCloseTo(99.98, 6);
    expect(lineValue({ mate: 10 })).toBeCloseTo(99.8, 6);
    expect(lineValue({ mate: 100 })).toBeCloseTo(98.0, 6);
    expect(lineValue({ mate: 150 })).toBeCloseTo(98.0, 6);    // counted up to 100
    expect(lineValue({ mate: 1 })).toBeGreaterThan(lineValue({ mate: 8 }));
  });
  it('mate against the side to move: 2n/100, and 0 when it is already mated', () => {
    expect(lineValue({ mate: -10 })).toBeCloseTo(0.2, 6);
    expect(lineValue({ mate: -1 })).toBeCloseTo(0.02, 6);
    expect(lineValue({ mate: 0 })).toBe(0);
    expect(lineValue({ mate: -1 })).toBeLessThan(lineValue({ mate: -8 }));
  });
  it('every mate lies above +10 pawns (97.5) or below -10 (2.5)', () => {
    for (let n = 1; n <= 300; n += 7) {
      expect(lineValue({ mate: n })).toBeGreaterThan(winPercent(1000));
      expect(lineValue({ mate: -n })).toBeLessThan(winPercent(-1000));
    }
  });
  it('without a mate it is exactly today\'s capped winning chance', () => {
    for (const cp of [0, 35, -120, 900, 1000, 5000, -5000]) expect(lineValue({ cp })).toBe(winPercent(cp));
    expect(lineValue({})).toBe(winPercent());
  });
});

describe('the sacrifice sniff for the deep pass', () => {
  it('the best reply takes a piece of ours that is not a pawn', () => {
    const fen = '4k3/5p2/8/8/8/8/4Q3/4K3 w - - 0 1';
    expect(replyTakesPiece(legal(fen, ['e2e7']), 'e8e7')).toBe(true);
  });
  it('taking a pawn, or not taking at all, is not', () => {
    const fen = '4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1';
    expect(replyTakesPiece(legal(fen, ['e2e4']), 'd4e3')).toBe(false);
    expect(replyTakesPiece(legal(START, ['e2e4']), 'e7e5')).toBe(false);
    expect(replyTakesPiece('not a position', 'e7e5')).toBe(false);
  });
});

describe('Miss: a chance let slip (decisions §2 and §3)', () => {
  const base = { loss: 40, winBefore: 80, winAfter: 40, prevLoss: 15 };
  it('a handed chance: the opponent lost 10 or more, the mover was winning and is not lost after', () => {
    expect(missOf(base)).toEqual({ kind: 'chance' });
  });
  it('the border is strict: a loss of exactly 10 is an Inaccuracy, never a Miss', () => {
    expect(missOf({ ...base, loss: 10, winAfter: 70 })).toBeNull();
    expect(missOf({ ...base, loss: 10.01, winAfter: 69.99 })).toEqual({ kind: 'chance' });
  });
  it('turning a won game into a lost one is a Blunder, not a Miss', () => {
    expect(missOf({ ...base, winBefore: 90, winAfter: 10, loss: 80 })).toBeNull();
  });
  it('the first move of a game has no previous loss, so no handed chance', () => {
    expect(missOf({ ...base, prevLoss: 0 })).toBeNull();
  });
  it('a missed mate is a Miss even when it also loses the game', () => {
    expect(missOf({ loss: 88.7, winBefore: 97.5, winAfter: 2.5, prevLoss: 0, mateBefore: 6 })).toEqual({ kind: 'mate', mateIn: 6 });
    // the mover is now mated instead
    expect(missOf({ loss: 95, winBefore: 97.5, winAfter: 2.5, prevLoss: 0, mateBefore: 6, mateAfter: -4 })).toEqual({ kind: 'mate', mateIn: 6 });
  });
  it('a mate kept, even a longer one, or a mate given, is not a Miss', () => {
    expect(missOf({ loss: 11, winBefore: 97.5, winAfter: 86, prevLoss: 0, mateBefore: 3, mateAfter: 9 })).toBeNull();
    expect(missOf({ loss: 11, winBefore: 97.5, winAfter: 86, prevLoss: 0, mateBefore: 3, mateAfter: 0 })).toBeNull();
  });
  it('a saved capped 97.5 with no mate recorded invents no missed mate', () => {
    expect(missOf({ loss: 60, winBefore: 97.5, winAfter: 37.5, prevLoss: 0 })).toBeNull();
  });
});

describe('Great: the only good move, or the move that turned the game', () => {
  const only: SpecialInput = { fenBefore: START, uci: 'g1f3', winBefore: 60, winAfter: 60, altWin: 40, altPv: ['e2e4'], isBest: true };

  it('the only good move: 10 or more better than the best other move, and every other move is worse than equal', () => {
    expect(judgeSpecial(only)).toEqual({ mark: 'great', why: { altUci: 'e2e4', altGap: 20, altValue: 40 } });
    expect(specialOf({ ...only, altWin: 52 })).toBeNull();                  // the other move is not worse than equal
    expect(specialOf({ ...only, winAfter: 70, winBefore: 70, altWin: 55 })).toBeNull(); // 15 better, but 55 is fine
  });
  it('the move that turned the game', () => {
    expect(judgeSpecial({ ...only, winBefore: 40, winAfter: 55, altWin: 48 }))
      .toEqual({ mark: 'great', why: { altUci: 'e2e4', altGap: 7, altValue: 48, turned: true } });
  });
  it('only the engine\'s first choice can be Great', () => {
    expect(specialOf({ ...only, isBest: false })).toBeNull();
  });
  it('never when the mover was in check', () => {
    const fen = '4k3/8/8/b7/8/8/8/RN1QK2R w KQ - 0 1';    // the bishop checks the king; six ways out
    expect(new Chess(fen).isCheck()).toBe(true);
    expect(legalCount(fen)).toBeGreaterThanOrEqual(6);
    expect(specialOf({ ...only, fenBefore: fen, uci: 'b1c3' })).toBeNull();
    // the same numbers without the check are Great (so the check is what stops it)
    expect(specialOf({ ...only, fenBefore: '4k3/8/8/8/8/8/8/RN1QK2R w KQ - 0 1', uci: 'b1c3' })).toBe('great');
  });
  it('never with fewer than six legal moves: the position is near-forced', () => {
    const fen = '7k/8/8/8/8/8/6PP/7K w - - 0 1';
    expect(legalCount(fen)).toBeLessThan(6);
    expect(specialOf({ ...only, fenBefore: fen, uci: 'g2g3' })).toBeNull();
  });
  it('never without a known other choice', () => {
    expect(specialOf({ ...only, altWin: undefined })).toBeNull();
  });
  it('a mate-aware other choice: the alternative mate in 3 is not "worse than equal"', () => {
    expect(specialOf({ ...only, winBefore: 97.5, winAfter: 97.5, mateBefore: 2, mateAfter: 1, altWin: 97.5, altMate: 3 })).toBeNull();
  });
});

describe('Brilliant: a sound sacrifice, also inside a winning attack (decisions §5)', () => {
  const gift: SpecialInput = { fenBefore: GIFT, uci: 'd3h7', winBefore: 62, winAfter: 61, altWin: 55, altPv: GIFT_ALT, pvAfter: GIFT_LINE, isBest: true };

  it('the "not already winning" gate is gone: a sacrifice that keeps a won game is brilliant', () => {
    legal(GIFT, ['d3h7', ...GIFT_LINE]);
    expect(specialOf({ ...gift, winBefore: 97, winAfter: 96.5, altWin: 96 })).toBe('brilliant');
  });
  it('a sacrifice that throws the win away is refused by the mate-aware keeps test', () => {
    expect(specialOf({ ...gift, winBefore: 80, winAfter: 77 })).toBeNull();
  });

  // decisions §1a: "keeps the win" in completely won positions
  it('(c) mate in 11 before, +10 with no mate after: still brilliant (a long mate is only the search\'s horizon)', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 11, altWin: 97.5, altMate: 11 })).toBe('brilliant');
  });
  it('(b) mate in 2 before, +10 with no mate after: not brilliant, that skips a short mate', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 2, altWin: 97.5, altMate: 2 })).toBeNull();
  });
  it('(d) before 97.5, after 96.0, no mate either side: the normal mate-aware test decides, unchanged', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 96.0, altWin: 90 })).toBe('brilliant');   // 1.5 lost: kept
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 95.0, altWin: 90 })).toBeNull();          // 2.5 lost: not kept
  });
  // one in three of the moves an earlier rule called Brilliant only made a forced mate longer
  it('a sacrifice that only makes a found mate longer is not brilliant (mate in 1 before, mate in 4 after)', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 1, mateAfter: 4, altWin: 97.5, altMate: 1, isBest: false })).toBeNull();
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 10, mateAfter: 12, altWin: 97.5, altMate: 10, isBest: false })).toBeNull();
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 3, mateAfter: 3, altWin: 97.5, altMate: 3, isBest: false })).toBeNull();
  });
  it('a sacrifice on the fastest mate is still brilliant (mate in 3 before, mate in 2 after)', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 3, mateAfter: 2, altWin: 97.5, altMate: 4, isBest: false })).toBe('brilliant');
  });
  it('the engine\'s first choice is not held to the mate count of two separate searches', () => {
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, mateBefore: 5, mateAfter: 5, altWin: 97.5, altMate: 6, isBest: true })).toBe('brilliant');
  });
  it('the guard also holds for Great: skipping a mate in 3 for +10 is never Great', () => {
    const only: SpecialInput = { fenBefore: START, uci: 'g1f3', winBefore: 97.5, winAfter: 97.5, mateBefore: 3, altWin: 40, altPv: ['e2e4'], isBest: true };
    expect(specialOf(only)).toBeNull();
    expect(specialOf({ ...only, mateBefore: 11 })).toBe('great');
  });
});

// ---------- whole saved games ----------

const line = (uci: string, o: Partial<EngineLine>): EngineLine => ({ uci, san: uci, win: 50, pv: [uci], depth: 20, ...o });

/** One saved move in the shape the app stores, from the position and the move. */
function rec(ply: number, fenBefore: string, uci: string, o: Partial<MoveRecord> = {}): MoveRecord {
  const c = new Chess(fenBefore);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined });
  const winBefore = o.winBefore ?? 60;
  const loss = o.loss ?? 0;
  return {
    ply, moveNumber: Math.ceil(ply / 2), color: m.color === 'w' ? 'white' : 'black', isPlayer: m.color === 'w',
    san: m.san, uci, fenBefore, fenAfter: c.fen(), winBefore, winAfter: winBefore - loss, loss,
    accuracy: 90, label: 'best', bestUci: uci, bestSan: m.san, whiteWinAfter: 50, phase: 'middlegame',
    clockState: 'unknown', decided: false, ...o,
  };
}

describe('marksOf: every move of a saved game, from its saved numbers', () => {
  it('a capped 97.5 with no stored lines is "no known mate": no missed-mate Miss is invented', () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const moves = [rec(1, fen, 'a1a2', { winBefore: 97.5, loss: 60, bestUci: 'a1a8' })];
    expect(marksOf(moves)[0]).toEqual({ label: 'blunder' });
  });
  it('a missed mate found in the stored deep lines is a Miss, with the mate distance kept for the text', () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const after = legal(fen, ['a1a2']);
    const moves = [
      rec(1, fen, 'a1a2', { winBefore: 97.5, loss: 60, bestUci: 'a1a7', bestSan: 'Ra7', lines: [line('a1a7', { win: 97.5, mate: 6 }), line('a1a2', { win: 37.5, cp: -50 })] }),
      rec(2, after, 'e8d7', { winBefore: 62.5, lines: [line('e8d7', { win: 62.5, cp: 50 })] }),
    ];
    expect(marksOf(moves)[0]).toEqual({ label: 'miss', missWhy: { kind: 'mate', mateIn: 6 } });
  });
  it('Brilliant and Great are only given when both positions had the deep look', () => {
    // the numbers say "only good move", but neither position was looked at deeply: no mark
    const shallow = [rec(1, START, 'g1f3', { winBefore: 60, secondWin: 40 }), rec(2, legal(START, ['g1f3']), 'e7e5', { winBefore: 40 })];
    expect(marksOf(shallow)[0]).toEqual({ label: 'best' });
    // the same with both deep looks: Great
    const deep = [
      rec(1, START, 'g1f3', { winBefore: 60, secondWin: 40, lines: [line('g1f3', { win: 60, cp: 150 }), line('e2e4', { win: 40, cp: -150 })] }),
      rec(2, legal(START, ['g1f3']), 'e7e5', { winBefore: 40, lines: [line('e7e5', { win: 40, cp: -150 })] }),
    ];
    const out = marksOf(deep)[0];
    expect(out.label).toBe('best');            // the plain mark is not re-decided
    expect(out.special).toBe('great');
    expect(out.specialWhy).toMatchObject({ altUci: 'e2e4' });
  });
});

describe('markReason: the mark in a few plain words', () => {
  it('brilliant', () => {
    const r = rec(45, GIFT, 'd3h7');
    expect(markReason({ ...r, specialWhy: { gave: 'b', took: '', outcome: 'wins_more' } }, 'brilliant')).toBe('You gave up your bishop, and it works.');
    expect(markReason({ ...r, isPlayer: false, specialWhy: { gave: 'nb', took: 'p', outcome: 'mate' } }, 'brilliant'))
      .toBe('Your opponent gave up their knight and bishop, and it works.');
  });
  it('great', () => {
    const r = rec(9, START, 'g1f3');
    expect(markReason({ ...r, specialWhy: { altUci: 'e2e4', altGap: 60, altValue: 10 } }, 'great')).toBe('The only move that keeps the game. Everything else loses.');
    expect(markReason({ ...r, specialWhy: { altUci: 'e2e4', altGap: 15, altValue: 45 } }, 'great')).toBe('The only move that keeps the game. Everything else is worse.');
    expect(markReason({ ...r, specialWhy: { altGap: 7, altValue: 48, turned: true } }, 'great')).toBe('This move turned the game around.');
  });
  it('miss, mate: says what it cost when the move also loses', () => {
    const r = rec(73, '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a2', { moveNumber: 37, bestSan: 'e5', label: 'miss', missWhy: { kind: 'mate', mateIn: 6 } });
    expect(markReason({ ...r, winAfter: 2.5 })).toBe('You had mate in 6 (37.e5). This lets it go, and now you are losing.');
    expect(markReason({ ...r, winAfter: 80 })).toBe('You had mate in 6 (37.e5). This lets it go.');
    expect(markReason({ ...r, isPlayer: false, color: 'black', bestSan: 'Qxc1+', winAfter: 2.5 }))
      .toBe('Your opponent had mate in 6 (37...Qxc1+). This lets it go, and now they are losing.');
  });
  it('miss, chance', () => {
    const r = rec(21, START, 'g1f3', { moveNumber: 11, bestSan: 'Nxe5', label: 'miss', missWhy: { kind: 'chance' } });
    expect(markReason(r)).toBe('Your opponent gave you a winning chance (11.Nxe5 was best). This lets it slip.');
    expect(markReason({ ...r, isPlayer: false, color: 'black' })).toBe('You gave your opponent a winning chance (11...Nxe5 was best). This lets it slip.');
  });
  it('no text for a plain mark', () => {
    expect(markReason(rec(1, START, 'e2e4'))).toBeUndefined();
  });
});

// decisions §4a: Great marks the idea, not its repetition
describe('Great marks the idea, not its repetition (decisions §4a)', () => {
  const perpetual = (JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'perpetual.json'), 'utf8')) as { moves: MoveRecord[] }).moves;
  const greats = (moves: MoveRecord[]) => marksOf(moves).map((k, i) => (k.special === 'great' ? moves[i].san : null)).filter(Boolean);

  it('a perpetual: three checks that each pass "only good move" give exactly one Great, the first', () => {
    // 20. Rg3+ Kh8 21. Bg7+ Kg8 22. Bh6+ (and the replies): each check is the only move that holds
    const three = perpetual.slice(0, 5);
    expect(three.filter((m) => m.isPlayer && /\+$/.test(m.san))).toHaveLength(3);
    expect(greats(three)).toEqual(['Rg3+']);
    // the whole perpetual, five checks: still one
    expect(greats(perpetual)).toEqual(['Rg3+']);
    // the other checks keep their plain mark
    expect(marksOf(perpetual)[2]).toEqual({ label: 'best' });
  });

  it('each check on its own would have been Great: it is the series that stops them', () => {
    // 21. Bg7+ with the move before it taken away is a first check again
    expect(greats(perpetual.slice(1, 3))).toEqual(['Bg7+']);
  });

  it('a move that brings back a position seen earlier in the game is never Great', () => {
    // 1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3: the position after 3. Nf3 is the one after 1. Nf3
    const only = (uci: string, win = 60) => [line(uci, { win, cp: 150 }), line('e2e4', { win: 40, cp: -150 })];
    const reply = (uci: string) => [line(uci, { win: 40, cp: -150 })];
    const f0 = START;
    const f1 = legal(f0, ['g1f3']);
    const f2 = legal(f1, ['g8f6']);
    const f3 = legal(f2, ['f3g1']);
    const f4 = legal(f3, ['f6g8']);
    const f5 = legal(f4, ['g1f3']);
    const moves = [
      rec(1, f0, 'g1f3', { secondWin: 40, lines: only('g1f3') }),
      rec(2, f1, 'g8f6', { winBefore: 40, lines: reply('g8f6') }),
      rec(3, f2, 'f3g1', { winBefore: 60, lines: [line('f3g1', { win: 60, cp: 150 }), line('d2d4', { win: 59, cp: 140 })] }),
      rec(4, f3, 'f6g8', { winBefore: 40, lines: reply('f6g8') }),
      rec(5, f4, 'g1f3', { secondWin: 40, lines: only('g1f3') }),
      rec(6, f5, 'g8f6', { winBefore: 40, lines: reply('g8f6') }),
    ];
    const out = marksOf(moves);
    expect(out[0].special).toBe('great');      // the first time: the idea
    expect(out[4].special).toBeUndefined();     // the same position again: no Great
    expect(out[4].label).toBe('best');          // the plain mark stands
  });

  it('a single only-move check with no series before it is still Great', () => {
    const fen = '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1';
    const after = legal(fen, ['d2d7']);
    const moves = [
      rec(1, fen, 'd2d7', { secondWin: 40, lines: [line('d2d7', { win: 60, cp: 150 }), line('d2d3', { win: 40, cp: -150 })] }),
      rec(2, after, 'e8d7', { winBefore: 40, lines: [line('e8d7', { win: 40, cp: -150 })] }),
    ];
    expect(moves[0].san).toBe('Qd7+');
    expect(marksOf(moves)[0].special).toBe('great');
  });
});
