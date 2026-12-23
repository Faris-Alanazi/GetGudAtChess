import { describe, expect, it } from 'vitest';
import { SPOT_ORDER } from '../../eval/spots';
import { moment, SLIPS, type Slip } from './fixture';
import { LECTURE } from './lecture';
import { ROAST_KEYS, roastKey, roastsFor } from './roast';
import { castOf, clockWords, leadOf, mateMoves, seconds, standing } from './scene';

describe('what is on the board, in words', () => {
  it('who has more', () => {
    expect(leadOf('4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', 'white')).toEqual({ points: 3, words: 'a knight up' });
    expect(leadOf('4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', 'black')).toEqual({ points: -3, words: 'a knight down' });
    expect(leadOf('4k3/8/8/8/8/8/PP6/4K3 w - - 0 1', 'white')).toEqual({ points: 2, words: 'two pawns up' });
    expect(leadOf('4k3/8/8/8/8/8/PP6/R3K3 w - - 0 1', 'white')).toEqual({ points: 7, words: 'a rook and two pawns up' });
    // a bishop for a knight is level; a rook for a bishop is only "ahead"
    expect(leadOf('4k1n1/8/8/8/8/8/8/4KB2 w - - 0 1', 'white')).toBeNull();
    expect(leadOf('4kb2/8/8/8/8/8/8/R3K3 w - - 0 1', 'white')).toEqual({ points: 2, words: 'ahead in material' });
    expect(leadOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'white')).toBeNull();
  });
  it('how he stands', () => {
    expect(standing('4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', 'white', 80)).toBe('You\'re clearly winning, a knight up.');
    expect(standing('4k3/p7/8/8/8/8/8/4K3 w - - 0 1', 'white', 50)).toBe('It\'s about even. You\'re a pawn down.');
    expect(standing('4k3/p7/8/8/8/8/8/4K3 w - - 0 1', 'white', 70)).toBe('You\'re better, even though you\'re a pawn down.');
    expect(standing('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white', 50)).toBe('It\'s about even.');
    expect(standing('4k3/p7/8/8/8/8/8/4K3 w - - 0 1', 'white', 15)).toBe('You\'re in trouble, a pawn down.');
  });
  it('time', () => {
    expect([seconds(0.4), seconds(1), seconds(3.4)]).toEqual(['a second', 'a second', '3 seconds']);
    expect([clockWords(0.6), clockWords(2.4), clockWords(45), clockWords(100), clockWords(330)]).toEqual(['one second', '2 seconds', '45 seconds', '1 minute', '5 minutes']);
  });
  it('the pieces of a mistake', () => {
    expect(castOf(moment(SLIPS.intoTake))).toEqual({ san: 'Ne5', mover: 'knight', to: 'e5', victim: 'knight', square: 'e5', taker: 'pawn' });
    expect(castOf(moment(SLIPS.ignored))).toMatchObject({ mover: 'king', victim: 'knight', square: 'f3', taker: 'bishop' });
    expect(castOf(moment(SLIPS.freePiece))).toEqual({ san: 'Ke2', mover: 'king', to: 'e2', prize: 'knight', prizeAt: 'h6' });
  });
  it('how far a checkmate is', () => {
    expect(mateMoves(moment(SLIPS.mate).fenAfter, ['e8e1'])).toBe(1);
    expect(mateMoves(SLIPS.freePiece.fen, SLIPS.freePiece.best)).toBeUndefined();
  });
});

describe('the jokes', () => {
  const keyed = Object.entries(SLIPS).map(([name, s]) => [name, moment(s as Slip)] as const);
  it('fit the mistake', () => {
    const keys = Object.fromEntries(keyed.map(([n, m]) => [n, roastKey(m)]));
    expect(keys).toEqual({ intoTake: 'moved_into_capture', ignored: 'ignored_threat', mate: 'mate1', missedMate: 'missed_mate1', freePiece: 'free_piece', fork: 'win_fork', quiet: 'quiet' });
  });
  it('every mistake has at least one, and none has a hole in it', () => {
    for (const [name, m] of keyed) {
      const lines = roastsFor(m);
      expect(lines.length, name).toBeGreaterThan(0);
      for (const l of lines) expect(l, name).not.toMatch(/undefined|null|NaN|  /);
    }
  });
  it('one that needs a piece the board does not show is left out', () => {
    const m = moment(SLIPS.ignored);
    const full = roastsFor(m).length;
    const bare = roastsFor({ ...m, why: { ...m.why, steps: m.why.steps.map((s) => ({ ...s, arrows: [], squares: [] })) } });
    expect(bare.length).toBeLessThan(full);
    expect(bare.length).toBeGreaterThan(0);
    for (const l of bare) expect(l).not.toContain('undefined');
  });
  it('a joke for every way a mistake can be named', () => {
    for (const k of ['moved_into_capture', 'left_unprotected', 'blocked_protector', 'opened_line', 'ignored_threat', 'fork', 'check_then_take', 'removed_protector', 'pawn_gets_through', 'trapped', 'other']) expect(ROAST_KEYS).toContain(k);
  });
});

describe('the short lessons', () => {
  it('one for every weak spot, short enough to read in twenty seconds', () => {
    expect(Object.keys(LECTURE).sort()).toEqual([...SPOT_ORDER].sort());
    for (const [id, text] of Object.entries(LECTURE)) {
      const words = text.split(/\s+/).length;
      expect(words, id).toBeGreaterThan(25);
      expect(words, id).toBeLessThan(75);
    }
  });
});
