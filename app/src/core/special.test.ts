import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  SPECIAL_VERSION, isObvious, isPieceSacrifice, judgeSpecial, looksLikeSacrifice, specialOf, specialReason, specialsOf, withSpecials,
  type SpecialInput,
} from './special';
import type { EngineLine, GameAnalysis, MoveRecord } from '../contracts/types';

/** Plays a line and fails loudly if a move in it is not legal (so a typo in a test line cannot hide). */
function legal(fen: string, moves: string[]): string {
  const c = new Chess(fen);
  for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.slice(4) || undefined });
  return c.fen();
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// The player's game, move 9: the bishop takes the queen on h5, the knight takes the player's queen back with check.
const HIS = 'r4rk1/ppp2ppp/2np1q1n/2bNp1NQ/2B1P1b1/3P4/PPP2PPP/R1B2RK1 b - - 0 9';
const HIS_LINE = ['d5f6', 'g7f6', 'g5h3', 'c6d4'];
// The classic bishop sacrifice on h7.
const GIFT = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';
const GIFT_LINE = ['g8h7', 'f3g5', 'h7g8', 'd1h5'];
// The queen is given up on g8 so that the knight mates on f7.
const SMOTHER = '5r1k/6pp/7N/8/2Q5/8/8/6K1 w - - 0 1';

describe('the sacrifice test behind Brilliant', () => {
  it('the player\'s bishop takes queen on h5 is a trade that wins a knight, not a sacrifice', () => {
    legal(HIS, ['g4h5', ...HIS_LINE]);
    expect(isPieceSacrifice(HIS, 'g4h5', HIS_LINE)).toBe(false);
    expect(looksLikeSacrifice(HIS, 'g4h5', HIS_LINE)).toBe(false);
  });
  it('a bishop given for a pawn on h7 is a sacrifice', () => {
    legal(GIFT, ['d3h7', ...GIFT_LINE]);
    expect(isPieceSacrifice(GIFT, 'd3h7', GIFT_LINE)).toBe(true);
  });
  it('a rook given for a knight is a sacrifice', () => {
    const fen = '2r3k1/5ppp/8/8/8/2N5/PP3PPP/6K1 b - - 0 1';
    const line = ['b2c3', 'g8f8', 'g1f1'];
    legal(fen, ['c8c3', ...line]);
    expect(isPieceSacrifice(fen, 'c8c3', line)).toBe(true);
  });
  it('a queen given up for checkmate is a sacrifice', () => {
    legal(SMOTHER, ['c4g8', 'f8g8', 'h6f7']);
    expect(isPieceSacrifice(SMOTHER, 'c4g8', ['f8g8', 'h6f7'])).toBe(true);
  });
  it('an even trade is not', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4N3/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1';
    const line = ['d7c6', 'd2d4', 'c8f5'];
    legal(fen, ['e5c6', ...line]);
    expect(isPieceSacrifice(fen, 'e5c6', line)).toBe(false);
  });
  it('giving one pawn is not', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const line = ['e5f4', 'g1f3', 'g7g5'];
    legal(fen, ['f2f4', ...line]);
    expect(isPieceSacrifice(fen, 'f2f4', line)).toBe(false);
  });
  it('a piece that is won back and ends level is a trade in disguise', () => {
    // a quiet move, bishop takes knight, rook attacks the bishop, a quiet move, rook takes bishop
    const fen = '6k1/8/8/8/1b6/2N5/8/R5K1 w - - 0 1';
    const line = ['b4c3', 'a1c1', 'g8f8', 'c1c3'];
    legal(fen, ['g1h1', ...line]);
    expect(looksLikeSacrifice(fen, 'g1h1', line)).toBe(true); // worth the long look
    expect(isPieceSacrifice(fen, 'g1h1', line)).toBe(false); // the long look says no
  });
  it('a line that stops before the player\'s own answer proves nothing', () => {
    // a quiet move, queen takes queen, king takes back
    const fen = '3qk3/8/8/8/8/8/8/3QK2R w - - 0 1';
    legal(fen, ['h1h2', 'd8d1', 'e1d1']);
    expect(isPieceSacrifice(fen, 'h1h2', ['d8d1', 'e1d1'])).toBe(false);
    expect(isPieceSacrifice(fen, 'h1h2', ['d8d1'])).toBe(false); // the engine line ends in the middle of the trade
  });
  it('no line, or a line that cannot be played: never a sacrifice, never an error', () => {
    expect(isPieceSacrifice(GIFT, 'd3h7', [])).toBe(false);
    expect(isPieceSacrifice(GIFT, 'd3h7', ['a1a8'])).toBe(false);
    expect(isPieceSacrifice('not a position', 'e2e4', ['e7e5'])).toBe(false);
  });
});

describe('the marks', () => {
  const quiet: SpecialInput = { fenBefore: START, uci: 'g1f3', winBefore: 60, winAfter: 60, altWin: 58 };
  const gift: SpecialInput = { fenBefore: GIFT, uci: 'd3h7', winBefore: 62, winAfter: 61, altWin: 55, altPv: ['e1g1', 'c7c5'], pvAfter: GIFT_LINE };

  it('an ordinary good move gets none', () => {
    expect(specialOf(quiet)).toBeNull();
  });
  it('the player\'s move 9 gets none: no sacrifice, and their other choice was as good', () => {
    expect(specialOf({ fenBefore: HIS, uci: 'g4h5', winBefore: 88, winAfter: 87, altWin: 88, altPv: ['c6d4'], pvAfter: HIS_LINE })).toBeNull();
  });
  it('brilliant: a sacrifice that keeps the position, given by choice', () => {
    legal(GIFT, gift.altPv!);
    expect(judgeSpecial(gift)).toEqual({ mark: 'brilliant', why: { gave: 'b', took: 'p', outcome: 'still_down' } });
    // not when it loses too much, or leaves the player worse
    expect(specialOf({ ...gift, winAfter: 59 })).toBeNull();
    expect(specialOf({ ...gift, winBefore: 49, winAfter: 49, altWin: 45 })).toBeNull();
    // since the grading study a sacrifice inside a winning attack is still brilliant (the "winning anyway" gate is gone)
    expect(specialOf({ ...gift, winBefore: 97.5, winAfter: 97.5, altWin: 97.5 })).toBe('brilliant');
  });
  it('not brilliant without proof that it was given by choice', () => {
    // the other choice is unknown
    expect(specialOf({ ...gift, altPv: undefined })).toBeNull();
    // the other choice loses a bishop too: the piece was lost anyway
    const alsoLoses = ['d3a6', 'b7a6', 'e1g1'];
    legal(GIFT, alsoLoses);
    expect(specialOf({ ...gift, altPv: alsoLoses })).toBeNull();
  });
  it('not brilliant when the game is a draw with it and a draw without it', () => {
    // bishop against pawn: the bishop steps next to the king and is taken, the pawn falls, only the kings are left
    const bare: SpecialInput = {
      fenBefore: '8/8/5Kp1/6Bk/8/8/8/8 w - - 2 69', uci: 'g5h4', winBefore: 50.7, winAfter: 50, altWin: 50, altPv: ['g5f4', 'h5g4', 'f4e3'], pvAfter: ['h5h4', 'f6g6'],
    };
    legal(bare.fenBefore, ['g5h4', ...bare.pvAfter!]);
    legal(bare.fenBefore, bare.altPv!);
    expect(isPieceSacrifice(bare.fenBefore, bare.uci, bare.pvAfter!)).toBe(true);
    expect(judgeSpecial(bare)).toBeNull();
    // the only way to hold the draw is another matter, and so is a sacrifice that leaves him better
    expect(specialOf({ ...bare, altWin: 20 })).toBe('brilliant');
    expect(specialOf({ ...gift, winBefore: 54, winAfter: 54, altWin: 53 })).toBe('brilliant');
    expect(specialOf({ ...gift, winBefore: 50, winAfter: 50, altWin: 50 })).toBeNull();
  });
  it('brilliant: a queen given up for checkmate', () => {
    const alt = ['g1h1', 'g7g6'];
    legal(SMOTHER, alt);
    expect(judgeSpecial({ fenBefore: SMOTHER, uci: 'c4g8', winBefore: 100, winAfter: 100, altWin: 60, altPv: alt, pvAfter: ['f8g8', 'h6f7'] }))
      .toEqual({ mark: 'brilliant', why: { gave: 'q', took: '', outcome: 'mate' } });
  });
  it('great: the only good move', () => {
    expect(judgeSpecial({ ...quiet, altWin: 45, altPv: ['e2e4'] })).toEqual({ mark: 'great', why: { altUci: 'e2e4', altGap: 15, altValue: 45 } });
    expect(specialOf({ ...quiet, altWin: 52 })).toBeNull(); // only 8 better
    expect(specialOf({ ...quiet, altWin: undefined })).toBeNull();
    expect(specialOf({ ...quiet, winAfter: 57, altWin: 40 })).toBeNull(); // lost 3 points
  });
  it('great: a move that turns a worse position into a better one', () => {
    expect(specialOf({ ...quiet, winBefore: 40, winAfter: 55, altWin: 48 })).toBe('great');
  });
  it('a plain recapture is never great', () => {
    const twoAgo = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const before = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    legal(twoAgo, ['e4d5', 'd8d5']);
    const back: SpecialInput = { fenBefore: before, uci: 'd8d5', winBefore: 50, winAfter: 50, altWin: 30 };
    expect(specialOf(back)).toBe('great');
    expect(specialOf({ ...back, fenTwoAgo: twoAgo, prevUci: 'e4d5' })).toBeNull();
  });
  it('knows the obvious move: forced, taking back, or taking what is simply there', () => {
    const fork = '6k1/3q1p1p/6p1/8/4N3/8/5PPP/6K1 w - - 0 1', free = '6k1/3q1p1p/6p1/4N3/8/8/5PPP/6K1 w - - 0 1';
    expect(isObvious(fork, 'e4f6')).toBe(false);
    expect(isObvious(free, 'e5d7')).toBe(true);
    expect(isObvious('4k3/8/8/8/8/8/4r3/4K2R w K - 0 1', 'e1e2')).toBe(true);
    const twoAgo = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', now = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(isObvious(now, 'd8d5', { fenBefore: twoAgo, uci: 'e4d5' })).toBe(true);
    expect(isObvious(now, 'g8f6', { fenBefore: twoAgo, uci: 'e4d5' })).toBe(false);
  });
  it('taking a piece that is simply there to be won is never great', () => {
    // the bishop takes a knight that nothing protects; every other move is far worse
    const free: SpecialInput = { fenBefore: '4k3/8/7n/8/8/8/8/2B1K3 w - - 0 1', uci: 'c1h6', winBefore: 90, winAfter: 90, altWin: 50 };
    expect(specialOf(free)).toBeNull();
    // the player's move 9 again, with the numbers of another analysis in which taking the queen was the engine's first choice
    expect(specialOf({ fenBefore: HIS, uci: 'g4h5', winBefore: 88, winAfter: 88, altWin: 45, altPv: ['c6d4'], pvAfter: HIS_LINE })).toBeNull();
  });
  it('the reason is said in plain words', () => {
    expect(specialReason('brilliant', { gave: 'b', took: 'p', outcome: 'still_down' }))
      .toBe('A real sacrifice: this gives up a bishop for a pawn, and four moves later the engine still rates the position just as good.');
    expect(specialReason('brilliant', { gave: 'q', took: '', outcome: 'mate' })).toBe('A real sacrifice: this gives up a queen, and it ends in checkmate.');
    expect(specialReason('great', { altUci: 'e2e4', altGap: 15.4 }, () => 'pawn to e4'))
      .toBe('The only good move here: the next best, pawn to e4, was 15 points worse.');
    // a Great given for turning the game says so, whatever the gap to the other move
    expect(specialReason('great', { altUci: 'e2e4', altGap: 12, turned: true }, () => 'pawn to e4'))
      .toBe('This move turned a worse position into a better one.');
  });
});

describe('marks on a saved analysis', () => {
  const line = (uci: string, win: number, pv: string[]): EngineLine => ({ uci, san: uci, win, pv, depth: 20 });
  const move = (p: Partial<MoveRecord>): MoveRecord => ({
    ply: 1, moveNumber: 1, color: 'white', isPlayer: true, san: 'x', uci: 'g1f3', fenBefore: START, fenAfter: START,
    winBefore: 60, winAfter: 60, loss: 0, accuracy: 100, label: 'best', bestUci: 'g1f3', secondWin: 58,
    whiteWinAfter: 60, phase: 'opening', clockState: 'normal', decided: false, ...p,
  });
  const analysis = (moves: MoveRecord[]): GameAnalysis => ({ id: 'g', gameId: 'g', moves } as unknown as GameAnalysis);

  it('are only read when they were worked out with the current rules', () => {
    const moves = [move({ ply: 3, special: 'great' })];
    expect(specialsOf(analysis(moves)).size).toBe(0);
    expect(specialsOf({ ...analysis(moves), specialVersion: SPECIAL_VERSION }).get(3)).toBe('great');
    expect(specialsOf({ ...analysis(moves), specialVersion: SPECIAL_VERSION - 1 }).size).toBe(0);
    expect(specialsOf(undefined).size).toBe(0);
  });

  it('an ordinary game needs no engine at all and gets no marks', async () => {
    let asked = 0;
    // (the last move of a game has no saved best reply, so it would get one quick look: here it is a worse position, which needs none)
    const out = await withSpecials(analysis([move({}), move({ ply: 2, winBefore: 40, winAfter: 40 })]), async () => {
      asked++;
      return [];
    });
    expect(asked).toBe(0);
    expect(out.specialVersion).toBe(SPECIAL_VERSION);
    expect(out.moves.some((m) => m.special)).toBe(false);
  });

  it('a sacrifice is found with the quick look and confirmed by the long look; old marks are replaced', async () => {
    const afterGift = legal(GIFT, ['d3h7']);
    const asked: string[] = [];
    // its deep Brilliant check (10M nodes) was saved earlier and holds
    const check = { nodes: 10_000_000, engine: 'lite' as const, before: [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])], after: [line('g8h7', 39, GIFT_LINE)] };
    const gift = move({ ply: 21, uci: 'd3h7', fenBefore: GIFT, fenAfter: afterGift, winBefore: 62, winAfter: 61, bestUci: 'd3h7', secondWin: 55, brilliantCheck: check });
    // the reply in the game, carrying a mark from older rules
    const stale = move({ ply: 22, color: 'black', uci: 'g8h7', bestUci: 'g8h7', fenBefore: afterGift, winBefore: 39, winAfter: 39, special: 'brilliant' });
    const out = await withSpecials(analysis([gift, stale]), async (fen, o) => {
      asked.push(`${o.deep ? 'long' : 'quick'}:${fen === GIFT ? 'before' : fen === afterGift ? 'after' : 'other'}`);
      if (fen === afterGift) return [line('g8h7', 39, GIFT_LINE)];
      if (fen === GIFT) return [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
      return [];
    });
    expect(asked.sort()).toEqual(['long:after', 'long:before', 'quick:after']);
    expect(out.moves[0].special).toBe('brilliant');
    expect(out.moves[0].specialWhy).toEqual({ gave: 'b', took: 'p', outcome: 'still_down' });
    expect(out.moves[0].refutation).toEqual(GIFT_LINE); // kept, so the reason can be checked later
    expect(out.moves[1].special).toBeUndefined();
  });

  it('without a saved deep check, the same sacrifice is not Brilliant: it gets what it would otherwise have (here no mark)', async () => {
    const afterGift = legal(GIFT, ['d3h7']);
    const gift = move({ ply: 21, uci: 'd3h7', fenBefore: GIFT, fenAfter: afterGift, winBefore: 62, winAfter: 61, bestUci: 'd3h7', secondWin: 55 });
    const asked: string[] = [];
    const out = await withSpecials(analysis([gift]), async (fen, o) => {
      asked.push(`${o.deep ? 'long' : 'quick'}:${fen === afterGift ? 'after' : 'before'}`);
      if (fen === afterGift) return [line('g8h7', 39, GIFT_LINE)];
      return [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
    });
    expect(out.moves[0].special).toBeUndefined();
    // withSpecials runs no deep check itself: the catch-up (core/brilliant.ts) adds it later
    expect(asked.sort()).toEqual(['long:after', 'long:before', 'quick:after']);
  });

  it('a saved deep check that does not hold takes the Brilliant away', async () => {
    const afterGift = legal(GIFT, ['d3h7']);
    // at 10M nodes the reply wins: the sacrifice no longer keeps the win
    const check = { nodes: 10_000_000, engine: 'lite' as const, before: [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])], after: [line('g8h7', 70, GIFT_LINE)] };
    const gift = move({ ply: 21, uci: 'd3h7', fenBefore: GIFT, fenAfter: afterGift, winBefore: 62, winAfter: 61, bestUci: 'd3h7', secondWin: 55, brilliantCheck: check });
    const out = await withSpecials(analysis([gift]), async (fen) => {
      if (fen === afterGift) return [line('g8h7', 39, GIFT_LINE)];
      return [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
    });
    expect(out.moves[0].special).toBeUndefined();
  });

  it('a mark the long look does not confirm is not given', async () => {
    const afterGift = legal(GIFT, ['d3h7']);
    const gift = move({ ply: 21, uci: 'd3h7', fenBefore: GIFT, fenAfter: afterGift, winBefore: 62, winAfter: 61, bestUci: 'd3h7', secondWin: 55 });
    const out = await withSpecials(analysis([gift]), async (fen, o) => {
      if (fen === afterGift) return [line('g8h7', o.deep ? 60 : 39, GIFT_LINE)]; // the long look: the sacrifice loses
      return [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
    });
    expect(out.moves[0].special).toBeUndefined();
  });
});
