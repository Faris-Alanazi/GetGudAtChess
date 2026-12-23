// The three looks of board vision, on positions built by hand where the answer is certain.
import { describe, expect, it } from 'vitest';
import { protectorsOf as oldProtectors } from './checks';
import { Chess } from 'chess.js';
import { answerOf, dangerOn, dangerSentence, pictureOf, pictureWords, protectorsOn } from './vision';

describe('look 1: what the move attacks', () => {
  it('a knight fork with check attacks the king and the rook', () => {
    const p = pictureOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')!;
    expect(answerOf(p, 'attacks')).toEqual(['a8', 'e8']);
    expect(p.check).toBe(true);
    const words = pictureWords(p, 'black').filter((l) => l.look === 'attacks').map((l) => l.text);
    expect(words).toContain('Their knight on c7 gives check.');
    expect(words).toContain('Their knight on c7 attacks your rook on a8.');
  });

  it('a bishop that moves out of the way opens its rook onto the queen', () => {
    const p = pictureOf('6k1/4q3/8/8/4B3/8/8/4R1K1 w - - 0 1', 'e4c6')!;
    expect(p.attacks).toEqual([{ square: 'e7', color: 'black', role: 'queen', from: 'e1', discovered: true }]);
    expect(pictureWords(p, 'white')[0].text).toBe('Your rook on e1 attacks their queen on e7. The bishop moved out of its way.');
  });

  it('castling: the rook that lands on f1 attacks along its file', () => {
    // (a queen on f7 would cover f1 and make castling illegal: a knight does not)
    const p = pictureOf('5k2/5n2/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')!;
    expect(p.attacks.map((a) => [a.square, a.from])).toEqual([['f7', 'f1']]);
  });

  it('pawns count like every other piece', () => {
    // the knight on c3 attacks the pawn on d5
    const p = pictureOf('6k1/8/8/3p4/8/8/8/1N4K1 w - - 0 1', 'b1c3')!;
    expect(answerOf(p, 'attacks')).toEqual(['d5']);
  });
});

describe('look 2: what is in danger, both sides', () => {
  it('after the discovered attack both the queen and the rook can be taken', () => {
    const p = pictureOf('6k1/4q3/8/8/4B3/8/8/4R1K1 w - - 0 1', 'e4c6')!;
    expect(answerOf(p, 'danger')).toEqual(['e1', 'e7']);
    expect(p.danger.every((d) => !d.protected)).toBe(true);
  });

  it('a protected knight attacked by a pawn is in danger; attacked by a knight it is only covered', () => {
    const byPawn = dangerOn('6k1/8/3p4/4N3/3P4/8/8/6K1 b - - 0 1');
    expect(byPawn).toMatchObject([{ square: 'e5', color: 'white', role: 'knight', by: 'd6', gain: 2, protected: true }]);
    // knight for knight is a fair trade, so e5 is not in danger; but the black knight on c6 has no protector,
    // and the pawn on d4, which it attacks, has none either
    const byKnight = dangerOn('6k1/8/2n5/4N3/3P4/8/8/6K1 b - - 0 1');
    expect(byKnight.map((d) => d.square)).toEqual(['d4', 'c6']);
  });

  it('a king is never in danger, even in check', () => {
    const p = pictureOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')!;
    expect(answerOf(p, 'danger')).toEqual(['a8']);
    expect(pictureWords(p, 'black').find((l) => l.look === 'danger')!.text)
      .toBe('Your rook on a8 is in danger: it has no protector, so their knight on c7 can take it for free.');
  });
});

describe('look 3: protection the move gave or took away', () => {
  it('the knight that protected the bishop moved away', () => {
    const p = pictureOf('6k1/8/4B3/8/3N4/8/8/6K1 w - - 0 1', 'd4b5')!;
    expect(p.protection).toEqual([{ square: 'e6', color: 'white', role: 'bishop', now: 'unprotected', lostTo: 'moved' }]);
    expect(pictureWords(p, 'white').find((l) => l.look === 'protection')!.text)
      .toBe('Your bishop on e6 has no protector: the knight that protected it moved away.');
  });

  it('a piece that moves to a square where nothing protects it', () => {
    const p = pictureOf('6k1/4q3/8/8/4B3/8/8/4R1K1 w - - 0 1', 'e4c6')!;
    expect(p.protection.map((c) => [c.square, c.now, c.lostTo])).toEqual([['c6', 'unprotected', 'went']]);
  });

  it('a piece that steps between a rook and what it protected blocks it, and is protected itself', () => {
    // the bishop on b2 also protected the rook on a1: it moved away from that too
    const p = pictureOf('6k1/8/8/N7/8/8/1B6/R5K1 w - - 0 1', 'b2a3')!;
    expect(p.protection.map((c) => [c.square, c.now, c.protector ?? c.lostTo])).toEqual([
      ['a1', 'unprotected', 'moved'],
      ['a3', 'protected', 'a1'],
      ['a5', 'unprotected', 'blocked'],
    ]);
  });

  it('a protector pinned to its own king does not protect (it could not take back)', () => {
    const fen = '7k/8/8/4b3/1N6/2B5/8/K7 w - - 0 1';
    expect(protectorsOn(fen, 'b4')).toEqual([]);
    // the old count, which the tap question used, said the pinned bishop protects it
    expect(oldProtectors(fen, 'b4')).toEqual(['c3']);
  });

  it('a king protects only where no other enemy piece would be waiting', () => {
    expect(protectorsOn('k6r/8/8/8/8/8/7P/6K1 w - - 0 1', 'h2')).toEqual(['g1']);
    // the queen takes on h2, and the rook behind it would be waiting: the king cannot take back
    expect(protectorsOn('k6r/7q/8/8/8/8/7P/6K1 w - - 0 1', 'h2')).toEqual([]);
  });

  it('a king cannot take back when a piece stands behind the first taker: said plainly, never "pinned"', () => {
    // White pawn b2, protected only by the king on c1. Black rook b5 with the queen b6 behind it on the b-file.
    const before = '4k3/8/q7/1r6/8/8/1P6/2K5 b - - 0 1';
    const after = '4k3/8/1q6/1r6/8/8/1P6/2K5 w - - 1 2';
    expect(new Chess(before).moves({ verbose: true }).some((m) => m.from === 'a6' && m.to === 'b6')).toBe(true);
    const legal = new Chess(after);
    expect(legal.fen()).toBe(after);
    expect(legal.isCheck()).toBe(false);

    // still in the danger list: the rook takes b2 and the king cannot take back
    const d = dangerOn(after).find((x) => x.square === 'b2')!;
    expect(d.by).toBe('b5');
    expect(d.protected).toBe(false);
    expect(d.pinnedProtector).toMatchObject({ square: 'c1', covered: 'b6', behindTaker: true });
    const said = dangerSentence(d, after, 'white');
    expect(said).toContain('their queen on b6');
    expect(said).toContain('their rook on b5');
    expect(said).toContain('your king on c1');
    expect(said).not.toContain('pinned to');
    expect(said).toBe(
      'Your pawn on b2 is in danger: only your king on c1 protects it, but the king cannot take back, because their queen on b6 stands behind their rook on b5: once the rook takes on b2, the queen covers b2. So their rook on b5 can take it for free.',
    );

    // the move that put the queen behind the rook: the pawn lost its protector, said the same plain way
    const p = pictureOf(before, 'a6b6')!;
    const words = pictureWords(p, 'white').map((l) => l.text);
    const lost = words.find((t) => t.startsWith('Your pawn on b2 lost its protector'))!;
    expect(lost).toBe(
      'Your pawn on b2 lost its protector: your king on c1 cannot take back, because their queen on b6 stands behind their rook on b5: once the rook takes on b2, the queen covers b2.',
    );
    expect(words.every((t) => !t.includes('pinned to their king') && !t.includes('pinned to your king'))).toBe(true);
  });

  it('a king is never protected or unprotected', () => {
    const p = pictureOf('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'e1d2')!;
    expect(p.protection.some((c) => c.role === 'king')).toBe(false);
  });
});

describe('the picture', () => {
  it('names the move and who made it', () => {
    const p = pictureOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')!;
    expect(p.san).toBe('Nc7+');
    expect(p.mover).toBe('white');
    expect(p.moved).toEqual({ from: 'b5', to: 'c7', role: 'knight' });
  });

  it('is null for an illegal move', () => {
    expect(pictureOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5b7')).toBeNull();
  });
});

// The two positions the player reported. They must never come back.
describe('the player\'s reported positions', () => {
  it('13 November, after 5...Bg4: e5 is in danger, because its only protector is pinned to the queen', () => {
    const p = pictureOf('r1bqkbnr/pp2pppp/2n5/2PpP3/8/5N2/PPP2PPP/RNBQKB1R b KQkq - 2 5', 'c8g4')!;
    expect(answerOf(p, 'attacks')).toEqual(['f3']);
    expect(p.attacks[0].pin).toEqual({ behind: 'd1', king: false });
    expect(answerOf(p, 'danger')).toEqual(['e5']);
    const words = pictureWords(p, 'black');
    expect(words.find((l) => l.look === 'danger')!.text).toBe(
      'Their pawn on e5 is in danger: your knight on c6 can take it. If their knight on f3 takes back, your bishop on g4 takes their queen on d1. So you win a pawn.',
    );
    expect(words.find((l) => l.look === 'attacks')!.text).toBe(
      'Your bishop on g4 attacks their knight on f3. The knight is pinned: if it moves, your bishop on g4 takes their queen on d1.',
    );
    const e5 = p.protection.find((c) => c.square === 'e5')!;
    expect(e5).toMatchObject({ now: 'unprotected', lostTo: 'pinned', pin: { protector: 'f3', by: 'g4', behind: 'd1', king: false } });
    // the knight itself is not in danger: taking it is only a trade
    expect(p.covered.map((c) => c.square)).toContain('f3');
  });

  it('23 October, after 19.Bxf6: e7 is in danger because the rook on e1 backs the bishop', () => {
    const p = pictureOf('r2q1rk1/2p1pp2/p4np1/1p3bp1/3B4/PB6/1PP2PPP/R2QR1K1 w - - 0 19', 'd4f6')!;
    expect(answerOf(p, 'danger')).toEqual(['e7', 'f6', 'g5']);
    const words = pictureWords(p, 'white').filter((l) => l.look === 'danger').map((l) => l.text);
    expect(words).toContain(
      'Their pawn on e7 is in danger: your bishop on f6 can take it. If their queen on d8 takes back, your rook on e1 takes their queen on e7. So you win a pawn.',
    );
    expect(words).toContain(
      'Your bishop on f6 is in danger: it has no protector, so their pawn on e7 can take it for free. It just took their knight, so if they take it, it is an even trade.',
    );
    // the pawn on e7 can simply take the bishop: it is not called pinned
    expect(p.attacks.find((a) => a.square === 'e7')!.pin).toBeUndefined();
    // the queens facing each other is only a trade
    expect(answerOf(p, 'danger')).not.toContain('d8');
  });
});
