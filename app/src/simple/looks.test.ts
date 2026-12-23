import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LOOKS_SHOWN, LOOKS_TITLE, LOOKS_TRAIN_HELP, LOOK_DOT, LOOK_LINES, looksAfterMove, looksOnPosition } from './looks';

/** Every position here is checked for legality by chess.js before it is used. */
function legal(fen: string, uci?: string): string {
  const c = new Chess(fen);
  if (uci) c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return c.fen();
}

// Black plays bishop f8 to c5: the white knight on d4 has no protector and the bishop can take it.
const BISHOP_HITS_KNIGHT = { fen: '4kb2/8/8/8/3N4/8/8/7K b - - 0 1', uci: 'f8c5' };
// White plays knight b3 to d4: the knight now stands where the black bishop on c5 takes it for nothing,
// and it attacks the free black rook on e6.
const KNIGHT_INTO_BISHOP = { fen: '4k3/8/4r3/2b5/8/1N6/8/7K w - - 0 1', uci: 'b3d4' };
// Black plays rook e2 to e6: the white knight on d4 can take it for nothing.
const ROOK_INTO_KNIGHT = { fen: '4k3/8/8/8/3N4/8/4r3/7K b - - 0 1', uci: 'e2e6' };
// Same bishop move, but a pawn on e3 protects the knight: bishop for knight is an even trade.
const EVEN_TRADE = { fen: '4kb2/8/8/8/3N4/4P3/8/7K b - - 0 1', uci: 'f8c5' };
// White to move: the rook on h3 (rook h8 takes it) and the knight on d4 (bishop c5 takes it) are both free.
const TWO_FREE = '6kr/8/8/2b5/3N4/7R/8/7K w - - 0 1';

describe('the three looks', () => {
  it('uses legal positions only', () => {
    for (const p of [BISHOP_HITS_KNIGHT, KNIGHT_INTO_BISHOP, ROOK_INTO_KNIGHT, EVEN_TRADE]) expect(() => legal(p.fen, p.uci)).not.toThrow();
    expect(() => legal(TWO_FREE)).not.toThrow();
  });

  it('a free knight is red for its owner on the owner’s turn', () => {
    const marks = looksAfterMove(BISHOP_HITS_KNIGHT.fen, BISHOP_HITS_KNIGHT.uci, 'white');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ tone: 'red', square: 'd4', by: 'c5', gain: 3 });
    expect(marks[0].text).toContain('Your knight on d4');
    expect(marks[0].text).toContain('their bishop on c5');
  });

  it('the same knight gets the red ring right after the owner’s own move left it free, and nothing blue is shown then', () => {
    const marks = looksAfterMove(KNIGHT_INTO_BISHOP.fen, KNIGHT_INTO_BISHOP.uci, 'white');
    // the black rook on e6 is free too, but it is not the viewer's turn: no blue after the viewer's own move
    expect(marks).toEqual([expect.objectContaining({ tone: 'ring', square: 'd4', by: 'c5', gain: 3 })]);
    expect(marks[0].text).toContain('Your knight on d4');
  });

  it('a piece of theirs that can be won is blue', () => {
    const marks = looksAfterMove(ROOK_INTO_KNIGHT.fen, ROOK_INTO_KNIGHT.uci, 'white');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ tone: 'blue', square: 'e6', by: 'd4', gain: 5 });
    expect(marks[0].text).toContain('Their rook on e6');
    expect(marks[0].text).toContain('your knight on d4');
  });

  it('an even trade shows nothing', () => {
    expect(looksAfterMove(EVEN_TRADE.fen, EVEN_TRADE.uci, 'white')).toEqual([]);
    expect(looksAfterMove(EVEN_TRADE.fen, EVEN_TRADE.uci, 'black')).toEqual([]);
  });

  it('works on a position given without a move', () => {
    const after = legal(BISHOP_HITS_KNIGHT.fen, BISHOP_HITS_KNIGHT.uci);
    expect(looksOnPosition(after, 'white')).toEqual([expect.objectContaining({ tone: 'red', square: 'd4', by: 'c5', gain: 3 })]);
    // the same position for Black, who is not to move: only Black's own pieces could get the ring, and none is free
    expect(looksOnPosition(after, 'black')).toEqual([]);
    // Black to move after the knight went to d4: White (not to move) sees only the ring, Black sees red and blue
    const afterKnight = legal(KNIGHT_INTO_BISHOP.fen, KNIGHT_INTO_BISHOP.uci);
    expect(looksOnPosition(afterKnight, 'white')).toEqual([expect.objectContaining({ tone: 'ring', square: 'd4' })]);
    expect(looksOnPosition(afterKnight, 'black')).toEqual([
      expect.objectContaining({ tone: 'red', square: 'e6', by: 'd4', gain: 5 }),
      expect.objectContaining({ tone: 'blue', square: 'd4', by: 'c5', gain: 3 }),
    ]);
  });

  it('puts the biggest gain first, then the square name', () => {
    const marks = looksOnPosition(TWO_FREE, 'white');
    expect(marks.map((m) => [m.tone, m.square, m.gain])).toEqual([
      ['red', 'h3', 5],
      ['red', 'd4', 3],
    ]);
  });

  it('never marks a king and shows at most a few per colour on the pages', () => {
    expect(LOOKS_SHOWN).toBe(3);
    const marks = looksOnPosition(TWO_FREE, 'white');
    expect(marks.every((m) => m.square !== 'g8' && m.square !== 'g1')).toBe(true);
  });

  it('says what each colour means, in the words of the questions', () => {
    expect(LOOK_LINES.map((l) => `${l.title}: ${l.text}`)).toEqual([
      'Red: What of mine can they take? (Threat?)',
      'Blue: What of theirs can I take? (Chance?)',
      'Red ring: Safe? After my move, what of mine can they take?',
    ]);
    // the ring is red too: it is drawn as a dashed circle round the piece
    expect(LOOK_LINES.map((l) => LOOK_DOT[l.tone])).toEqual(['#d81e1e', '#0f73cf', '#d81e1e']);
    expect(LOOK_LINES.map((l) => l.ring)).toEqual([false, false, true]);
    // the ring is called what it is, everywhere: no mark is named orange any more
    expect(LOOK_LINES.map((l) => l.tone)).toEqual(['red', 'blue', 'ring']);
    expect(Object.keys(LOOK_DOT).sort()).toEqual(['blue', 'red', 'ring']);
  });

  it('the switch and the Train page say "a red ring", never orange', () => {
    for (const s of [LOOKS_TITLE, LOOKS_TRAIN_HELP]) {
      expect(s).toContain('(Threat?)');
      expect(s).toContain('(Chance? · Take)');
      expect(s).toContain('a red ring');
      expect(s).toContain('(Safe?)');
      expect(s).not.toMatch(/orange/i);
    }
  });
});
