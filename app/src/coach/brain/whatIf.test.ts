import { describe, expect, it } from 'vitest';
import { load } from '../../core/board';
import type { Look } from '../../why/why';
import { engine, moment, SLIPS, step } from './fixture';
import { askedOf, changed, changesFor, judgeChange, testsFor, testWords, type Change, type WhatIf } from './whatIf';

const M = {
  take: moment(SLIPS.intoTake), threat: moment(SLIPS.ignored), mate: moment(SLIPS.mate), missedMate: moment(SLIPS.missedMate), free: moment(SLIPS.freePiece),
};
const says = (m: Parameters<typeof changesFor>[0]) => changesFor(m).map((c) => c.say);
const change = (m: Parameters<typeof changesFor>[0], say: string): Change => {
  const c = changesFor(m).find((x) => x.say === say);
  if (!c) throw new Error(`no such change: ${say}. There are: ${says(m).join(' ')}`);
  return c;
};

describe('a position with one thing changed', () => {
  it('takes a piece away or adds a pawn, and keeps whose turn it is', () => {
    const f = changed(SLIPS.intoTake.fen, [['d6', null], ['c4', { type: 'p', color: 'w' }]])!;
    expect(load(f)!.get('d6')).toBeUndefined();
    expect(load(f)!.get('c4')).toEqual({ type: 'p', color: 'w' });
    expect(f.split(' ')[1]).toBe('w');
  });
  it('is no position when the side that just moved would stand in check', () => {
    // the bishop on e5 shields the king on e8 from the rook on e1
    const fen = '4k3/8/8/4b3/8/8/8/4RK2 w - - 0 1';
    expect(changed(fen, [['e5', null]])).toBeNull();
    expect(changed(fen, [['f1', null]])).toBeNull();
  });
  it('without the rook in the corner nobody castles there', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(changed(fen, [['h1', null]])!.split(' ')[2]).toBe('Qkq');
  });
});

describe('what the coach changes', () => {
  it('a move that was not safe: their piece that took is gone, or a pawn protects now', () => {
    expect(askedOf(M.take)).toEqual({ ask: 'safe', uci: 'f3e5' });
    expect(says(M.take)).toEqual(['I took their pawn on d6 off the board.', 'I gave you a pawn on d4.', 'I gave you a pawn on f4.']);
  });
  it('a threat he left alone: the same, for the piece that fell', () => {
    expect(says(M.threat)).toEqual(['I took their bishop on g4 off the board.', 'I gave you a pawn on e2.', 'I gave you a pawn on g2.']);
  });
  it('a checkmate he allowed: the piece is gone, or his king has a way out', () => {
    expect(says(M.mate)).toEqual([
      'I took their rook on e8 off the board.', 'Your pawn stands on f3 now, not on f2.', 'Your pawn stands on g3 now, not on g2.', 'Your pawn stands on h3 now, not on h2.',
    ]);
  });
  it('a chance he missed: asked about the better move, with a pawn that takes back', () => {
    expect(askedOf(M.free)).toEqual({ ask: 'wins', uci: 'c1h6' });
    expect(says(M.free)).toContain('I gave them a pawn on g7.');
  });
  it('a checkmate he missed: their king gets a way out', () => {
    expect(askedOf(M.missedMate)).toEqual({ ask: 'mates', uci: 'e8e1' });
    expect(says(M.missedMate)).toContain('Their pawn stands on h3 now, not on h2.');
  });
  it('nothing for a move that was only weaker, or whose reason the board does not show', () => {
    expect(changesFor(moment(SLIPS.quiet))).toEqual([]);
    expect(changesFor({ ...M.take, ask: null })).toEqual([]);
    expect(changesFor({ ...M.take, why: { ...M.take.why, mechanism: 'other' } })).toEqual([]);
  });
  it('every change is a position where the move can be played, with the changed squares named', () => {
    for (const m of Object.values(M)) {
      for (const c of changesFor(m)) {
        const { uci } = askedOf(m)!;
        expect(load(step(c.fen, uci)), c.say).not.toBeNull();
        expect(c.squares.length).toBeGreaterThan(0);
        for (const q of c.squares) expect(c.say).toContain(q);
      }
    }
  });
});

describe('what is true there', () => {
  it('their piece is gone: safe', async () => {
    const c = change(M.take, 'I took their pawn on d6 off the board.');
    const look = engine([c.fen, ['f3e5', 'e8e7'], 260], [step(c.fen, 'f3e5'), ['e8e7', 'e1e2'], -250]);
    const t = (await judgeChange(M.take, c, look))!;
    expect(t).toMatchObject({ ask: 'safe', yes: true, uci: 'f3e5', line: ['e8e7', 'e1e2'] });
    expect(t.why).toBe('The best they have is ...Ke7, and you lose nothing.');
    expect(testWords(t)).toBe('I took their pawn on d6 off the board. Is Ne5 safe now?');
  });
  it('protected by a pawn, but the pawn that takes is worth less: still not safe', async () => {
    const c = change(M.take, 'I gave you a pawn on d4.');
    const look = engine([c.fen, ['f3g5', 'e8e7'], 350], [step(c.fen, 'f3e5'), ['d6e5', 'd4e5', 'e8e7'], -100]);
    expect(await judgeChange(M.take, c, look)).toMatchObject({ yes: false, why: 'They play ...dxe5 and win a knight for a pawn.' });
  });
  it('a bishop for a knight is an even trade: safe, because he takes back', async () => {
    const c = change(M.threat, 'I gave you a pawn on g2.');
    const then = step(c.fen, 'e1f1');
    const look = engine([c.fen, ['f3d4', 'e8e7'], 130], [then, ['g4f3', 'g2f3', 'e8e7'], -100], [step(then, 'g4f3'), ['g2f3', 'e8e7'], 100]);
    expect(await judgeChange(M.threat, c, look)).toMatchObject({ yes: true, why: 'After ...Bxf3 you take back with gxf3, and nothing is lost.', line: ['g4f3', 'g2f3', 'e8e7'] });
  });
  it('the king has a way out: the check does not end the game any more', async () => {
    const c = change(M.mate, 'Your pawn stands on h3 now, not on h2.');
    const then = step(c.fen, 'd1d7');
    const look = engine([c.fen, ['d1d7', 'e8e1'], 300], [then, ['e8e2', 'd7a7'], -290], [step(then, 'e8e1'), ['g1h2', 'e1e2'], 280]);
    expect(await judgeChange(M.mate, c, look)).toMatchObject({ yes: true, why: '...Re1+ doesn\'t end the game any more: you answer Kh2.', line: ['e8e1', 'g1h2', 'e1e2'] });
  });
  it('a piece that had nothing to do with it is gone: still checkmate', async () => {
    const m = moment({ ...SLIPS.mate, fen: '4r1k1/8/8/8/8/1n6/5PPP/3R2K1 w - - 0 1' });
    const c = change(m, 'I took their knight on b3 off the board.');
    const look = engine([c.fen, ['g2g3', 'e8e1'], 300], [step(c.fen, 'd1d7'), ['e8e1'], 'm1']);
    expect(await judgeChange(m, c, look)).toMatchObject({ yes: false, why: 'They play ...Re1#, and that is checkmate.' });
  });
  it('a take that they can answer now is only a trade', async () => {
    const c = change(M.free, 'I gave them a pawn on g7.');
    const look = engine([c.fen, ['c1e3', 'h6f5'], 0], [step(c.fen, 'c1h6'), ['g7h6', 'e1e2'], 100]);
    expect(await judgeChange(M.free, c, look)).toMatchObject({ ask: 'wins', yes: false, why: 'They take back with ...gxh6, and you have won nothing.' });
  });
  it('the checkmate he missed: no longer one when the king can run', async () => {
    const c = change(M.missedMate, 'Their pawn stands on h3 now, not on h2.');
    const t = (await judgeChange(M.missedMate, c, engine([step(c.fen, 'e8e1'), ['g1h2', 'e1e2'], -500])))!;
    expect(t).toMatchObject({ ask: 'mates', yes: false, why: 'They answer Kh2, and it\'s no checkmate.' });
    // the question must not tell: no sign for check or checkmate behind the move
    expect(testWords(t)).toBe('Their pawn stands on h3 now, not on h2. Does ...Re1 still lead to checkmate?');
  });
  it('says nothing when it is not clear', async () => {
    const c = change(M.take, 'I took their pawn on d6 off the board.');
    // the move costs a pawn and a half against the best one and leaves him under his pieces, but nothing falls that the board can show
    const look = engine([c.fen, ['f3g5', 'e8e7'], 300], [step(c.fen, 'f3e5'), ['e8e7', 'e1e2'], -150]);
    expect(await judgeChange(M.take, c, look)).toBeNull();
    // he is mated whatever he plays: that says nothing about the move
    expect(await judgeChange(M.take, c, engine([c.fen, ['f3g5', 'e8e7'], '-m2'], [step(c.fen, 'f3e5'), ['e8e7', 'e1e2'], 'm2']))).toBeNull();
  });
});

describe('the tests he gets', () => {
  const gone = change(M.take, 'I took their pawn on d6 off the board.'), d4 = change(M.take, 'I gave you a pawn on d4.'), f4 = change(M.take, 'I gave you a pawn on f4.');
  const look = engine(
    [gone.fen, ['f3e5', 'e8e7'], 260], [step(gone.fen, 'f3e5'), ['e8e7', 'e1e2'], -250],
    [d4.fen, ['f3g5', 'e8e7'], 350], [step(d4.fen, 'f3e5'), ['d6e5', 'd4e5', 'e8e7'], -100],
    [f4.fen, ['f3g5', 'e8e7'], 350], [step(f4.fen, 'f3e5'), ['d6e5', 'f4e5', 'e8e7'], -100],
  );
  it('up to three, with a yes and a no among them, in the same order every time', async () => {
    const a = await testsFor(M.take, look), b = await testsFor(M.take, look);
    expect(a).toHaveLength(3);
    expect(new Set(a.map((t) => t.yes))).toEqual(new Set([true, false]));
    expect(b.map((t) => t.say)).toEqual(a.map((t) => t.say));
  });
  it('the order is another one at another moment: the first answer is not always the same', async () => {
    const first = new Set<boolean>();
    for (let ply = 21; ply < 61; ply += 2) first.add((await testsFor({ ...M.take, ply }, look))[0].yes);
    expect(first).toEqual(new Set([true, false]));
  });
  it('only one when every answer is the same: more would be answered without looking', async () => {
    const same = engine(...[gone, d4, f4].flatMap((c): [string, string[], number][] => [[c.fen, ['f3e5', 'e8e7'], 260], [step(c.fen, 'f3e5'), ['e8e7', 'e1e2'], -400]]), ...[d4, f4].map((c): [string, string[], number] => [step(step(c.fen, 'f3e5'), 'd6e5'), [c === d4 ? 'd4e5' : 'f4e5', 'e8e7'], 400]));
    const xs: WhatIf[] = await testsFor(M.take, same);
    expect(xs.map((t) => t.yes)).toEqual([true]);
  });
  it('a test the deeper look does not agree with is never asked', async () => {
    const asked = await testsFor(M.take, look);
    // the deeper look says of one of them what the first one did not see: the move loses the knight there too
    const [t] = asked.filter((x) => x.yes);
    const deeper = engine([t.fen, ['f3d4', 'e8e7'], 260], [step(t.fen, 'f3e5'), ['e8e7', 'e1e2'], 400]);
    const both: Look = (fen, o) => (o.nodes > 1000 ? deeper(fen, o).catch(() => look(fen, o)) : look(fen, o));
    expect((await testsFor(M.take, both, 1000)).map((x) => x.say)).not.toContain(t.say);
  });
  it('stops as soon as he has gone on', async () => {
    expect(await testsFor(M.take, look, undefined, () => false)).toEqual([]);
  });
});
