import { describe, expect, it } from 'vitest';
import type { Why } from '../../../why/why';
import { litBoard, litWin, questionRows } from './rows';

// Black to move: Black's queen on c3 can take the pawn on a3 (blue for Black); White's queen on d5 can take b7 (red).
const BEFORE = '6k1/pp3ppp/8/3Q4/8/P1q1P2P/5PP1/6K1 b - - 0 22';
const AFTER_PLAYED = '6k1/pp3ppp/8/3Q4/2q5/P3P2P/5PP1/6K1 w - - 1 23';

const why: Why = {
  best: 'c3c1',
  lines: [
    { q: 'threat', text: 'After your Qc4, they play Qd8# and it is checkmate.' },
    { q: 'chance', text: 'Qc1+ gives check.' },
  ],
  arrows: [],
  proofs: [],
  views: [
    { on: 'afterPlayed', fen: AFTER_PLAYED, arrows: [{ from: 'd5', to: 'd8', tone: 'red', on: 'afterPlayed' }, { from: 'c3', to: 'c4', tone: 'green', on: 'afterPlayed' }] },
    { on: 'before', fen: BEFORE, arrows: [{ from: 'c3', to: 'c1', tone: 'blue', on: 'before' }, { from: 'c3', to: 'c1', tone: 'green', on: 'before' }] },
  ],
};

describe('the three question rows under the move', () => {
  it('are always the three questions, in order', () => {
    expect(questionRows(why).map((r) => r.q)).toEqual(['threat', 'chance', 'better']);
    expect(questionRows(null).map((r) => r.q)).toEqual(['threat', 'chance', 'better']);
  });

  it('keep the "Why?" sentences word for word, each under its own question', () => {
    const [threat, chance, better] = questionRows(why);
    expect(threat.texts).toEqual(['After your Qc4, they play Qd8# and it is checkmate.']);
    expect(chance.texts).toEqual(['Qc1+ gives check.']);
    expect(better.texts).toEqual([]);
  });

  it('say nothing of their own when there are no facts (never a made-up sentence)', () => {
    for (const r of questionRows(null)) expect(r.texts).toEqual([]);
    const two = questionRows({ ...why, lines: [...why.lines, { q: 'chance', text: 'It also threatens Qxa3.' }], views: [...why.views, why.views[1]] });
    expect(two[1].texts).toEqual(['Qc1+ gives check.', 'It also threatens Qxa3.']);
  });

  it('Better? names the best move (a saved engine fact) when it was not the move played', () => {
    const [, , better] = questionRows(why, { fen: BEFORE, played: 'c3c4' });
    expect(better.texts).toEqual(['Best: Qc1+.']);
    expect(better.view).toBeNull();
  });

  it('Better? says the move played was the best one when it was', () => {
    const same: Why = {
      ...why, best: 'c3c4',
      lines: [...why.lines, { q: 'better', text: 'Your Qc4 is about as good.' }],
      proofs: [{ kind: 'mate', fen: BEFORE, moves: [] }, { kind: 'quiet', fen: BEFORE, moves: [] }, { kind: 'about_same', fen: BEFORE, moves: ['c3c4'] }],
      views: [...why.views, why.views[1]],
    };
    const [, , better] = questionRows(same, { fen: BEFORE, played: 'c3c4' });
    expect(better.texts).toEqual(['Qc4 was the best move.']);
  });

  it('Better? adds nothing when the best move cannot be read on the board', () => {
    const [, , better] = questionRows({ ...why, best: 'h8h1' }, { fen: BEFORE, played: 'c3c4' });
    expect(better.texts).toEqual([]);
  });

  it('Better? never calls another move "best" beside a Best mark: the longer look speaks for itself', () => {
    // the mark follows the first look; the "Why?" facts follow a longer look, which sometimes prefers another move
    const markedBest = questionRows(why, { fen: BEFORE, played: 'c3c4', markedBest: true })[2];
    expect(markedBest.texts).toEqual(['A longer look prefers Qc1+.']);
    // marked Excellent (the first look liked Qc1+ a little more), but the longer look rates the move played the best
    const same: Why = { ...why, best: 'c3c4' };
    expect(questionRows(same, { fen: BEFORE, played: 'c3c4', markedBest: false })[2].texts).toEqual(['A longer look rates Qc4 the best move.']);
    // when the two looks agree, the plain words stay
    expect(questionRows(why, { fen: BEFORE, played: 'c3c4', markedBest: false })[2].texts).toEqual(['Best: Qc1+.']);
    expect(questionRows(same, { fen: BEFORE, played: 'c3c4', markedBest: true })[2].texts).toEqual(['Qc4 was the best move.']);
    // a checkmate played is the best move, whatever other mate the longer look lists first
    const MATE_BEFORE = '6k1/5ppp/8/8/8/8/5PPP/R3R1K1 w - - 0 1';
    expect(questionRows({ ...why, best: 'e1e8' }, { fen: MATE_BEFORE, played: 'a1a8', markedBest: true })[2].texts).toEqual(['Ra8# was the best move.']);
    // a move with no mark yet (not analysed): the longer look's words as before
    expect(questionRows(why, { fen: BEFORE, played: 'c3c4' })[2].texts).toEqual(['Best: Qc1+.']);
  });

  it('point at the board of their first sentence', () => {
    const [threat, chance, better] = questionRows(why);
    expect(threat.view).toBe(0);
    expect(chance.view).toBe(1);
    expect(better.view).toBeNull();
  });
});

describe('the board a lit row shows', () => {
  const rows = questionRows(why);

  it('a sentence about the board after the move shows that board', () => {
    const b = litBoard(rows[0], why, BEFORE);
    expect(b.on).toBe('afterPlayed');
    expect(b.fen).toBe(AFTER_PLAYED);
  });

  it('a row with no sentence of its own shows the moment before the move', () => {
    const b = litBoard(rows[2], why, BEFORE);
    expect(b.on).toBe('before');
    expect(b.fen).toBe(BEFORE);
  });

  it('draws only the colour of its question', () => {
    const t = litBoard(rows[0], why, BEFORE);
    expect(t.shapes.length).toBeGreaterThan(0);
    expect(t.shapes.every((s) => s.brush === 'red')).toBe(true);
    expect(t.highlights.every((h) => h.color === 'red')).toBe(true);
    const c = litBoard(rows[1], why, BEFORE);
    expect(c.shapes.every((s) => s.brush === 'blue')).toBe(true);
    expect(c.highlights.every((h) => h.color === 'blue')).toBe(true);
  });

  it('Chance? colours what the mover can take before the move, Threat? what the other side can take', () => {
    const c = litBoard(rows[1], why, BEFORE);
    expect(c.highlights.map((h) => h.square)).toContain('a3');
    const noView = litBoard({ q: 'threat', texts: [], view: null, views: [] }, why, BEFORE);
    expect(noView.highlights.map((h) => h.square)).toContain('b7');
    expect(noView.shapes.every((s) => s.brush === 'red')).toBe(true);
  });

  it('Better? draws the best move in green, and nothing else', () => {
    const b = litBoard(rows[2], why, BEFORE);
    expect(b.shapes).toEqual([{ orig: 'c3', dest: 'c1', brush: 'green' }]);
    expect(b.highlights).toEqual([]);
  });

  it('with no facts yet, Better? draws nothing', () => {
    const b = litBoard({ q: 'better', texts: [], view: null, views: [] }, null, BEFORE);
    expect(b).toEqual({ on: 'before', fen: BEFORE, shapes: [], highlights: [] });
  });

  it('never draws the same arrow twice', () => {
    const b = litBoard(rows[1], why, BEFORE);
    const keys = b.shapes.map((s) => `${s.orig}${s.dest}${s.brush}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// Found in a review: after their move Threat? can hold "They threaten ..." and a trap; the row
// showed only the first sentence's board, so the trap's board ("If you play Nxe4") could never be seen.
describe('a row with two boards', () => {
  const AFTER_TRY = '6k1/pp3ppp/8/3Q4/2q5/P3P2P/5PP1/6K1 w - - 1 23';
  const two: Why = {
    best: 'c3c1',
    lines: [
      { q: 'threat', text: 'They threaten Qxb7.' },
      { q: 'threat', text: 'If you play Qc4, they play Qd8#.' },
    ],
    arrows: [],
    proofs: [],
    views: [
      { on: 'before', fen: BEFORE, arrows: [{ from: 'd5', to: 'b7', tone: 'red', on: 'before' }] },
      { on: 'afterTry', fen: AFTER_TRY, arrows: [{ from: 'd5', to: 'd8', tone: 'red', on: 'afterTry' }], move: 'c3c4', label: 'If you play Qc4' },
    ],
  };
  it('keeps every board of the row, in the order of its sentences', () => {
    expect(questionRows(two)[0].views).toEqual([0, 1]);
  });
  it('the first press shows the first board, the next press the trap\'s board', () => {
    const [threat] = questionRows(two);
    expect(litBoard(threat, two, BEFORE).on).toBe('before');
    const trap = litBoard(threat, two, BEFORE, 1);
    expect(trap).toMatchObject({ on: 'afterTry', fen: AFTER_TRY, move: 'c3c4', label: 'If you play Qc4' });
    expect(trap.shapes).toEqual([{ orig: 'd5', dest: 'd8', brush: 'red' }]);
  });
});

// The bar said -4.3 (after his move) while the board stood before that move, where he was winning.
describe('the score bar of a lit row', () => {
  it('belongs to the board the row shows', () => {
    expect(litWin('before', 17, 98)).toBe(98);
    expect(litWin('afterPlayed', 17, 98)).toBe(17);
    // the best move keeps what the position was worth
    expect(litWin('afterBest', 17, 98)).toBe(98);
  });
  it('is empty after a move nobody played: that position has no number', () => {
    expect(litWin('afterTry', 17, 98)).toBeUndefined();
  });
});
