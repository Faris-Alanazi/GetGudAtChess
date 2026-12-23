import { describe, expect, it } from 'vitest';
import { Chess, type Square } from 'chess.js';
import { explainMove, whyFacts, type MoveWhy, type WhyInput } from './why';

/** Fails loudly when a line in a test is not legal, and gives the position after the first move. */
function after(fen: string, moves: string[]): string {
  const c = new Chess(fen);
  let first = '';
  moves.forEach((m, k) => {
    c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.slice(4) || undefined });
    if (k === 0) first = c.fen();
  });
  return first;
}

/** Explains a move and checks that every arrow starts on a piece of the board it is drawn on. */
function why(i: WhyInput): MoveWhy {
  const fenAfter = after(i.fenBefore, [i.uci, ...(i.refutation ?? [])]);
  if (i.bestLine) after(i.fenBefore, i.bestLine);
  const w = explainMove(i);
  if (!w) throw new Error('no explanation');
  for (const s of w.steps) {
    const board = new Chess(s.where === 'before' ? i.fenBefore : fenAfter);
    for (const a of s.arrows) expect(board.get(a.from as Square), `arrow ${a.from}${a.to} in "${s.text}"`).toBeTruthy();
    expect(s.text).not.toMatch(/undefined|null|NaN/);
  }
  return w;
}

describe('why a move loses material', () => {
  it('the piece the player moved can be taken where it stands', () => {
    const w = why({ fenBefore: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'e1e2', 'e8e7'], bestLine: ['f3d4', 'e8e7'], mine: true });
    expect(w.kind).toBe('loses_material');
    expect(w.mechanism).toBe('moved_into_capture');
    expect(w.summary).toBe('Your knight on e5 can be taken by their pawn on d6, and nothing protects it there.');
    expect(w.steps.map((s) => s.where)).toEqual(['after', 'before']);
    expect(w.steps[0].arrows).toEqual([{ from: 'd6', to: 'e5', color: 'red' }]);
    expect(w.steps[1].text).toBe('Better was knight to d4.');
    expect(w.steps[1].arrows).toEqual([{ from: 'f3', to: 'd4', color: 'green' }]);
  });

  it('its only guard is pinned: nothing can take back, and it is not called protected', () => {
    // the rook on e2 stands between the rook on a2 and the king on g2
    const w = why({ fenBefore: '4k3/8/3p4/8/8/5N2/r3R1K1/8 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'g2f3', 'e8e7'], bestLine: ['f3d4', 'e8d7'], mine: true });
    expect(w.mechanism).toBe('moved_into_capture');
    expect(w.summary).toBe('Your knight on e5 can be taken by their pawn on d6, and nothing can take back there.');
  });

  it('the same mistake by the player\'s opponent is told the other way round', () => {
    const w = why({ fenBefore: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'e1e2', 'e8e7'], bestLine: ['f3d4', 'e8e7'], mine: false });
    expect(w.summary).toBe('Their knight on e5 can be taken by your pawn on d6, and nothing protects it there.');
  });

  it('the player took something that was protected, with a piece worth more', () => {
    // the queen takes a pawn that a pawn protects
    const w = why({ fenBefore: '4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', uci: 'd1d5', refutation: ['c6d5', 'e1e2', 'e8e7'], bestLine: ['e1e2', 'e8e7'], mine: true });
    expect(w.mechanism).toBe('moved_into_capture');
    expect(w.summary).toBe('Your queen took a pawn on d5, but that pawn was protected: their pawn on c6 takes back, and a queen is worth more than a pawn.');
  });

  it('the piece the player moved was the protector', () => {
    const w = why({ fenBefore: '4k3/6b1/8/8/3N4/8/8/3QK3 w - - 0 1', uci: 'd1b1', refutation: ['g7d4', 'e1e2', 'e8e7'], bestLine: ['d4f3', 'e8e7'], mine: true });
    expect(w.mechanism).toBe('left_unprotected');
    expect(w.summary).toBe('Your queen stopped protecting your knight on d4, so their bishop takes it.');
    expect(w.steps.map((s) => s.where)).toEqual(['before', 'after', 'before']);
    expect(w.steps[0].text).toBe('Before your move, your queen on d1 was the only piece protecting your knight on d4.');
    expect(w.steps[0].arrows).toEqual([{ from: 'd1', to: 'd4', color: 'blue' }]);
    expect(w.steps[1].text).toBe('You moved it to b1. Now nothing protects the knight, so their bishop takes it.');
    expect(w.steps[1].arrows).toEqual([{ from: 'g7', to: 'd4', color: 'red' }]);
  });

  it('the piece the player moved was standing in the line of an attacker', () => {
    const w = why({ fenBefore: '4k3/1b6/8/8/4P3/8/8/4K2R w - - 0 1', uci: 'e4e5', refutation: ['b7h1', 'e1e2', 'e8e7'], bestLine: ['h1h2', 'e8e7'], mine: true });
    expect(w.mechanism).toBe('opened_line');
    expect(w.summary).toBe('Moving your pawn opened the line from their bishop to your rook on h1.');
    expect(w.steps[0].squares).toEqual([{ square: 'e4', color: 'yellow' }]);
  });

  it('the piece was already attacked and the move did not save it', () => {
    const w = why({ fenBefore: '4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 1', uci: 'e1d2', refutation: ['g4f3', 'd2e3', 'f3h5'], bestLine: ['f3d4', 'e8e7'], mine: true });
    expect(w.mechanism).toBe('ignored_threat');
    expect(w.summary).toBe('Their bishop was already attacking your knight on f3, and this move did not save it.');
    expect(w.steps[0].text).toBe('Their bishop on g4 was already attacking your knight on f3, and nothing protected it.');
    expect(w.steps[2].text).toBe('Better was knight to d4: the knight moves out of danger.');
  });

  it('a fork: one piece attacks two at once', () => {
    const w = why({ fenBefore: '4k3/8/8/8/1n6/3B4/8/R3K3 w - - 0 1', uci: 'd3h7', refutation: ['b4c2', 'e1d2', 'c2a1', 'd2c3'], bestLine: ['d3e4', 'e8e7'], mine: true });
    expect(w.mechanism).toBe('fork');
    expect(w.summary).toBe('This lets their knight attack your king and your rook at the same time from c2.');
    expect(w.steps[0].squares.map((s) => s.square).sort()).toEqual(['a1', 'e1']);
  });
});

describe('why: checkmates, missed chances and quiet moves', () => {
  it('a move that lets the opponent give checkmate', () => {
    const w = why({ fenBefore: '4r1k1/8/8/8/8/8/5PPP/3R2K1 w - - 0 1', uci: 'd1d7', refutation: ['e8e1'], bestLine: ['g2g3', 'e8e1', 'g1g2'], mine: true });
    expect(w.kind).toBe('allows_mate');
    expect(w.summary).toBe('This lets them give checkmate at once: rook to e1.');
    expect(w.steps[1].text).toBe('Better was pawn to g3.');
  });

  it('a checkmate the player did not play', () => {
    const w = why({ fenBefore: '4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', uci: 'g8f8', refutation: ['g2g3', 'f8e7'], bestLine: ['e8e1'], mine: true });
    expect(w.kind).toBe('missed_mate');
    expect(w.summary).toBe('You had checkmate here: rook to e1.');
  });

  it('a free piece the player did not take', () => {
    const w = why({ fenBefore: '4k3/8/7n/8/8/8/8/2B1K3 w - - 0 1', uci: 'e1e2', refutation: ['h6f5', 'e2d3'], bestLine: ['c1h6', 'e8e7'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.summary).toBe('You could have won their knight with bishop takes knight on h6. Nothing protects it.');
  });

  it('says how a missed win works: a free piece', () => {
    const w = why({ fenBefore: '4k3/8/7n/8/8/8/8/2B1K3 w - - 0 1', uci: 'e1e2', refutation: ['h6f5', 'e2d3'], bestLine: ['c1h6', 'e8e7'], mine: true });
    expect(w.how).toBe('free_piece');
  });

  it('says how a missed win works: taking a protected piece that is worth more', () => {
    // the knight takes a rook that a pawn protects
    const w = why({ fenBefore: '4k3/5p2/4r3/8/3N4/8/8/6K1 w - - 0 1', uci: 'g1g2', refutation: ['e6e7', 'g2g3'], bestLine: ['d4e6', 'f7e6'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.summary).toBe('You could have won their rook for a knight with knight takes rook on e6. A knight is worth less than a rook, so it does not matter that the rook is protected.');
    expect(w.how).toBe('worth_more');
  });

  it('a piece whose only guard is pinned to the king is not called protected', () => {
    // the knight on e5 looks at c4, but it stands between the queen on g3 and its king
    const at = { fenBefore: '8/5B2/3k4/4n3/2q5/6Q1/8/6K1 w - - 0 1', uci: 'g1h1', refutation: ['d6e7', 'h1g1'], bestLine: ['f7c4', 'd6e7'] };
    const w = why({ ...at, mine: true });
    expect(w.summary).toBe('You could have won their queen with bishop takes queen on c4. Their knight on e5 protects it, but it cannot take back: your queen on g3 pins it to the king.');
    expect(w.how).toBe('worth_more');
    expect(why({ ...at, mine: false }).summary).toMatch(/ Your knight on e5 protects it, but it cannot take back: their queen on g3 pins it to the king\.$/);
  });

  it('a pinned guard is named too when the capture gives check, and a check that was uncovered is no pin', () => {
    // the pawn on d3 stands between the rook on d8 and its king; the knight takes with check
    const pinned = why({ fenBefore: '3r4/ppp1k3/8/4p1n1/4P3/P1PP2RR/2PK3P/8 b - - 2 27', uci: 'a7a6', refutation: ['h3h7', 'e7f6'], bestLine: ['g5e4', 'd2e3', 'e4g3'], mine: true });
    expect(pinned.summary).toMatch(/ Their pawn on d3 protects it, but it cannot take back: your rook on d8 pins it to the king\.$/);
    // the pawn takes and uncovers the queen on e4: the king is in check, so nobody has time to take back
    const check = why({ fenBefore: 'r1bqk2r/ppp3pp/2np4/2b1P3/4Q3/5N2/PPP2PPP/RNB1K2R w KQ - 0 9', uci: 'b1c3', refutation: ['c8f5', 'e4e2'], bestLine: ['e5d6', 'e8f8'], mine: true });
    expect(check.summary).toBe('You could have won their pawn with pawn takes pawn on d6. It looks protected, but nothing can take back.');
  });

  it('a king cannot take back a piece that is guarded', () => {
    const w = why({ fenBefore: '4k3/4b3/2N5/8/8/8/8/4R1K1 w - - 0 1', uci: 'g1h1', refutation: ['e8f8', 'h1g1'], bestLine: ['c6e7', 'e8f7'], mine: true });
    expect(w.summary).toBe('You could have won their bishop with knight takes bishop on e7. Only their king protects it, and it cannot take back: your rook on e1 guards that square.');
  });

  it('says how a missed win works: a trade that comes out ahead', () => {
    // knight takes bishop, queen takes back, rook takes the queen
    const w = why({ fenBefore: '3qk3/8/8/3b4/8/2N5/8/3RK3 w - - 0 1', uci: 'e1e2', refutation: ['d5c6', 'e2e3'], bestLine: ['c3d5', 'd8d5', 'd1d5'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('trade');
  });

  it('a capture that starts a longer trade is a trade too', () => {
    // knight takes knight, pawn takes back, bishop takes the pawn: one pawn up at the end
    const w = why({ fenBefore: '4k3/8/2p5/3n4/8/2N5/6B1/4K3 w - - 0 1', uci: 'c3e4', refutation: ['e8e7', 'e1e2'], bestLine: ['c3d5', 'c6d5', 'g2d5'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('trade');
  });

  it('says how a missed win works: a fork', () => {
    const w = why({ fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', uci: 'e1e2', refutation: ['a8a5', 'b5c3'], bestLine: ['b5c7', 'e8d7', 'c7a8'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('fork');
  });

  it('says how a missed win works: a check, then a piece is taken', () => {
    const w = why({ fenBefore: '2q1k3/8/8/8/8/8/8/4K2R w - - 0 1', uci: 'e1e2', refutation: ['c8c2', 'e2e3'], bestLine: ['h1h8', 'e8e7', 'h8c8'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('check_then_take');
  });

  it('says how a missed win works: an attack on a piece that is then won', () => {
    const w = why({ fenBefore: '4k3/8/8/n7/8/8/1P6/4K3 w - - 0 1', uci: 'e1e2', refutation: ['a5c4', 'e2d3'], bestLine: ['b2b4', 'e8e7', 'b4a5'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('attack');
  });

  it('names the piece that really attacks when a move only opens its way', () => {
    // the knight steps aside, and the bishop behind it looks at the knight on f6
    const w = why({ fenBefore: '6k1/5p1p/5n2/8/3N4/8/1B6/6K1 w - - 0 1', uci: 'g1h1', refutation: ['f6e4', 'h1g1'], bestLine: ['d4b3', 'g8f8', 'b2f6'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.summary).toContain('It opens the way for your bishop on b2, which attacks their knight on f6.');
    expect(w.how).toBe('attack');
    // the pawn goes to e6, and it is the bishop behind it that looks at c5
    const x = why({ fenBefore: 'r1bqkb1r/pp2p1pp/2n2n2/2Pp4/8/1B3N2/PPP2PPP/RNBQK2R w KQkq - 1 9', uci: 'c1g5', refutation: ['e7e6', 'e1g1', 'f8c5'], bestLine: ['e1g1', 'e7e6', 'b1c3'], mine: true });
    expect(x.steps.map((s) => s.text).join(' ')).toContain("After this move their pawn goes to e6, and now their bishop on f8 attacks your pawn on c5. In the engine's line it cannot be saved, so they win it.");
  });

  it('says how a missed win works: later in the line, when the code cannot say more', () => {
    const w = why({ fenBefore: '4k3/p6p/8/8/8/8/6P1/R3K3 w - - 0 1', uci: 'e1e2', refutation: ['h7h6', 'e2e3'], bestLine: ['g2g4', 'h7h6', 'a1a7'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('later');
  });

  it('only a missed win has a "how"', () => {
    const w = why({ fenBefore: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'e1e2', 'e8e7'], bestLine: ['f3d4', 'e8e7'], mine: true });
    expect(w.how).toBeUndefined();
  });

  it('a move where nothing is won or lost says so, and claims nothing more', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const w = why({ fenBefore: start, uci: 'a2a3', refutation: ['e7e5', 'e2e4'], bestLine: ['e2e4', 'e7e5'], mine: true });
    expect(w.kind).toBe('quiet');
    expect(w.summary).toBe('Nothing is won or lost at once here. Better was pawn to e4: it puts a pawn in the middle.');
    expect(w.bare).toBeUndefined();
  });

  it('what the better move does about their best answer is a reason; without any the engine\'s word is marked as bare', () => {
    const fen = 'rnbqkbnr/pp2pppp/2p5/3p4/4PP2/3B4/PPPP2PP/RNBQK1NR b KQkq - 1 3';
    const w = why({ fenBefore: fen, uci: 'g8f6', refutation: ['e4e5', 'f6g8'], bestLine: ['e7e5', 'f4e5'], mine: true });
    expect(w.steps.map((s) => s.text)).toEqual([
      'Nothing is won or lost at once here. Better was pawn to e5: it takes the square e5 before their pawn gets there.',
      'After your move, their best answer is pawn to e5: it attacks your knight on f6.',
    ]);
    expect(w.bare).toBeUndefined();
    const none = why({ fenBefore: '8/8/4k3/8/8/2K5/7P/8 w - - 0 1', uci: 'c3b3', refutation: ['e6f5', 'b3c3'], bestLine: ['h2h3', 'e6f5'], mine: true });
    expect(none).toMatchObject({ kind: 'quiet', bare: true });
    expect(none.summary).toBe('Nothing is won or lost at once here. The engine rates pawn to h3 higher than king to b3.');
  });

  it('gives nothing when there is no engine line, and never throws', () => {
    expect(explainMove({ fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', uci: 'a2a3', mine: true })).toBeNull();
    expect(explainMove({ fenBefore: 'nonsense', uci: 'a2a3', refutation: ['e7e5'], mine: true })).toBeNull();
    expect(explainMove({ fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', uci: 'a2a5', refutation: ['e7e5'], mine: true })).toBeNull();
  });

  it('the steps are handed to the coach as numbered facts', () => {
    const w = why({ fenBefore: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'e1e2', 'e8e7'], bestLine: ['f3d4', 'e8e7'], mine: true });
    expect(whyFacts(w)).toEqual([
      'Step 1 (on the position after the player\'s move): Your knight on e5 can be taken by their pawn on d6, and nothing protects it there.',
      'Step 2 (on the position before the player\'s move): Better was knight to d4.',
    ]);
  });
});

describe('why: only a trade the player comes out of behind is called a loss', () => {
  it('pawn takes pawn and a pawn takes back is level: the pawn lost later is the loss', () => {
    const w = why({
      fenBefore: 'r1bqkbnr/p3pppp/2p5/2pp4/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5', uci: 'e4d5',
      refutation: ['c6d5', 'e1g1', 'e7e6', 'c2c4', 'd5d4', 'b2b4', 'c5b4'],
      bestLine: ['d2d3', 'g8f6', 'e4e5', 'f6d7', 'b2b3', 'e7e6', 'c1b2'], mine: true,
    });
    expect(w.kind).toBe('loses_material');
    expect(w.mechanism).toBe('other');
    expect(w.summary).toBe('After this move they win your pawn. It starts with pawn takes pawn on d5.');
  });

  it('a check on the way does not hide the piece the player stopped protecting', () => {
    const w = why({
      fenBefore: 'r1b1kb1r/pppqppp1/3p3p/7n/1nPPPP2/3BB2P/PP4P1/RN1QK1NR w KQkq - 1 8', uci: 'e3f2',
      refutation: ['b4d3', 'd1d3', 'h5f4', 'd3f3', 'e7e5', 'g1e2', 'f4e2'],
      bestLine: ['g2g4', 'h5g3', 'h1h2'], mine: true,
    });
    expect(w.mechanism).toBe('left_unprotected');
    expect(w.summary).toBe('Your bishop stopped protecting your pawn on f4, so their knight takes it.');
  });

  it('a check that really wins the piece is still told as a check', () => {
    const w = why({
      fenBefore: '6k1/ppp2p2/2p5/7p/4n1N1/2P1P3/PP2K1PP/RN5r w - - 0 21', uci: 'e2f3',
      refutation: ['e4d2', 'f3e2', 'd2b1', 'g4f6', 'g8g7', 'f6h5', 'g7h6'],
      bestLine: ['g4e5', 'f7f5'], mine: true,
    });
    expect(w.mechanism).toBe('check_then_take');
    expect(w.summary).toBe('This lets them give check and then take your knight.');
  });
});

describe('why: taking the same piece with the other piece is not a missed win', () => {
  it('two pawns can take the bishop: the player took it, only with the other pawn', () => {
    const w = why({
      fenBefore: 'rn1qkb1r/pp2pppp/2p2B2/3p3b/3PP3/2N2P2/PPP3PP/R2QKBNR b KQkq - 0 6', uci: 'e7f6',
      refutation: ['h2h4', 'f6f5', 'e4f5', 'f7f6', 'd1d2', 'f8d6', 'e1f2'],
      bestLine: ['g7f6', 'h2h4', 'h7h6', 'g1e2', 'h5g6', 'e4d5', 'c6d5'], mine: true,
    });
    expect(w.kind).toBe('quiet');
    expect(w.sameCapture).toBe(true);
    expect(w.how).toBeUndefined();
    expect(w.summary).toBe('Both moves take the bishop on f6. The engine rates taking with the pawn from g7 higher than taking with the pawn from e7.');
    expect(w.bare).toBe(true);
    // and the one concrete thing there is to see: what the other side answers
    expect(w.steps.map((s) => [s.where, s.text])).toEqual([['before', w.summary], ['after', 'After your move, their best answer is pawn to h4.']]);
    expect(w.steps[1].arrows).toEqual([{ from: 'h2', to: 'h4', color: 'red' }]);
  });

  it('what the other piece does about their answer is the reason: the pawn on c3 guards the knight on d4', () => {
    const w = why({
      fenBefore: 'r3r1k1/pp1b1pbp/1q4p1/3B4/3N4/2n4P/PPP1NPP1/R2QR1K1 w - - 0 17', uci: 'e2c3',
      refutation: 'b6d4 c3e4 d7e6 d1d4 g7d4 d5e6 e8e6 c2c3 a8e8 g1f1 e6e4 c3d4 e8e6 e1e4 e6e4 a1d1 g8f8 f2f3 e4e6 f1f2'.split(' '),
      bestLine: 'b2c3 a8d8 d1b1 d7h3 b1b6 a7b6 d5b3 g7d4 e2d4 e8e1 a1e1 d8d4 c3d4 h3d7 f2f3'.split(' '), mine: true,
    });
    expect(w).toMatchObject({ kind: 'quiet', sameCapture: true });
    expect(w.bare).toBeUndefined();
    expect(w.summary).toBe('Both moves take the knight on c3. Better was taking with the pawn from b2: after it, queen takes knight on d4 lets you take the queen there.');
  });

  it('queens come off and nothing else happens: the answer is all there is to show', () => {
    const w = why({
      fenBefore: 'r2q2k1/pp3pp1/2n4p/3P1r2/4pB2/6P1/PP3P1P/R2QR1K1 b - - 0 18', uci: 'd8d5',
      refutation: ['d1d5', 'f5d5', 'a1c1', 'a8d8', 'g1g2'],
      bestLine: ['f5d5', 'd1g4', 'f7f5', 'g4h5', 'd8d7', 'a1c1', 'a8d8'], mine: true,
    });
    expect(w.kind).toBe('quiet');
    expect(w.sameCapture).toBe(true);
    expect(w.summary).toBe('Both moves take the pawn on d5. The engine rates taking with the rook from f5 higher than taking with the queen from d8.');
    expect(w.steps[1].text).toBe('After your move, their best answer is queen takes queen on d5: it trades queens.');
  });

  it('says when the answer goes for the piece that just moved, and only when nothing went for it before', () => {
    // the queen took on c3 and the rook comes to c8 behind it: a rook is worth less than a queen
    const w = why({ fenBefore: 'r5k1/5ppp/8/8/8/2p5/1P3PPP/2QR2K1 w - - 0 1', uci: 'c1c3', refutation: ['a8c8', 'c3f3'], bestLine: ['b2c3', 'a8c8', 'd1d3'], mine: true });
    expect(w.sameCapture).toBe(true);
    expect(w.steps[1]).toMatchObject({ where: 'after', text: 'After your move, their best answer is rook to c8: it attacks your queen on c3.', squares: [{ square: 'c3', color: 'red' }] });
  });

  it('a different free piece the player did not take is still a missed win', () => {
    const w = why({ fenBefore: '4k3/8/8/n6p/8/8/8/R3K2R w - - 0 1', uci: 'h1h5', refutation: ['a5c6', 'h5h8', 'e8e7'], bestLine: ['a1a5', 'e8e7', 'a5h5'], mine: true });
    expect(w.kind).toBe('missed_win');
    expect(w.how).toBe('free_piece');
    expect(w.sameCapture).toBeUndefined();
  });

  it('when both moves win material it says so', () => {
    const w = why({ fenBefore: '4k3/8/8/p6p/8/8/8/R3K2R w - - 0 1', uci: 'a1a5', refutation: ['e8e7', 'a5a8'], bestLine: ['h1h5', 'e8e7', 'h5h8'], mine: true });
    expect(w.kind).toBe('quiet');
    expect(w.summary).toBe('Material is won here either way. The engine rates rook takes pawn on h5 higher than rook takes pawn on a5.');
  });
});

describe('why: what the piece that took left behind (real moments from his games)', () => {
  it('the queen took, and the bishop she guarded is gone', () => {
    const w = why({
      fenBefore: 'r3k2r/pp3p2/2Nqpp1p/8/Qb1pP1P1/3P3P/PP2KP2/R4B1R b kq - 0 17', uci: 'd6c6',
      refutation: ['a4b4', 'h6h5', 'f1g2', 'c6c2', 'e2f3'], bestLine: ['b7c6', 'a4b3', 'h6h5', 'f1g2', 'h5g4'], mine: true,
    });
    expect(w).toMatchObject({ kind: 'loses_material', mechanism: 'left_unprotected' });
    expect(w.sameCapture).toBeUndefined();
    expect(w.steps.map((s) => s.text)).toEqual([
      'Before your move, your queen on d6 was the only piece protecting your bishop on b4.',
      'You moved it to c6. Now nothing protects the bishop, so their queen takes it.',
      'Better was pawn takes knight on c6, and the queen keeps protecting the bishop.',
    ]);
  });

  it('the knight took a pawn, and the pawn it guarded falls', () => {
    const w = why({
      fenBefore: 'r1bqkb1r/pppp1ppp/2n5/4P3/3p2n1/2P2N2/PP3PPP/RNBQKB1R w KQkq - 1 6', uci: 'f3d4',
      refutation: ['g4e5', 'f2f4', 'e5g6', 'f1d3'], bestLine: ['c3d4', 'd7d6', 'h2h3', 'g4h6'], mine: true,
    });
    expect(w.mechanism).toBe('left_unprotected');
    expect(w.summary).toBe('Your knight stopped protecting your pawn on e5, so their knight takes it.');
  });

  it('the rook took back, and the bishop that was already hit stays there', () => {
    const w = why({
      fenBefore: 'r1bQ1rk1/1p3ppp/p1n5/4p1b1/4P3/2P2N2/P3BPPP/2R1R1K1 b - - 0 16', uci: 'f8d8',
      refutation: ['f3g5', 'h7h6', 'g5f3', 'c8e6'], bestLine: ['g5d8', 'e1d1', 'd8e7', 'f3d2'], mine: true,
    });
    expect(w.mechanism).toBe('ignored_threat');
    expect(w.steps.at(-1)!.text).toBe('Better was bishop takes queen on d8: the bishop moves out of danger.');
  });

  it('the same piece is lost after the better take too: then it is not the reason', () => {
    const w = why({
      fenBefore: 'r3k2r/pp3p2/2Nqpp1p/8/Qb1pP1P1/3P3P/PP2KP2/R4B1R b kq - 0 17', uci: 'd6c6',
      refutation: ['a4b4', 'h6h5', 'f1g2'], bestLine: ['b7c6', 'a4b4', 'd6b4'], mine: true,
    });
    expect(w).toMatchObject({ kind: 'quiet', sameCapture: true });
  });
});

describe('why: a trade that is over is not reopened, and a check must really win the piece', () => {
  it('knights are traded level, and the pawn that took back is lost much later: no simple reason is claimed', () => {
    const w = why({
      fenBefore: 'r2qkb1r/1p3npp/p4n2/3N3Q/3p4/P2B4/1PP2PPP/2K1R2R b kq - 5 15', uci: 'f8e7',
      refutation: ['d5f6', 'g7f6', 'e1e6', 'a8c8', 'h1e1', 'c8c7', 'e6f6'], bestLine: ['f8e7'], mine: true,
    });
    expect(w.kind).toBe('loses_material');
    expect(w.mechanism).toBe('other');
    expect(w.summary).toBe('After this move they win your pawn. It starts with knight takes knight on f6.');
  });

  it('a check, then quiet moves, then a pawn falls: the check is not called the reason', () => {
    const w = why({
      fenBefore: 'r1bq1rk1/pp1nb1p1/2pp3p/5p2/3P4/2NBQN1P/PPP2PP1/R4RK1 b - - 0 12', uci: 'f5f4',
      refutation: ['e3e6', 'g8h8', 'e6g6', 'd7f6', 'c3e2', 'c8e6', 'e2f4'], bestLine: ['d6d5', 'c3e2'], mine: true,
    });
    expect(w.mechanism).toBe('other');
    expect(w.summary).toBe('After this move they win your pawn. It starts with queen to e6.');
  });
});

describe('why: a pawn the player wins back on its square is not the pawn they lost', () => {
  it('the pushed pawn is taken and won back; the pawn that was hanging all along is the loss', () => {
    const w = why({
      fenBefore: 'r5k1/1qp2ppp/3p1n2/2b1p3/2p1P3/2NP3P/1PPB1PP1/3Q1R1K w - - 4 17', uci: 'f2f4',
      refutation: ['e5f4', 'd1c1', 'a8b8', 'd2f4', 'b7b2', 'c1b2', 'b8b2', 'f1b1'], bestLine: ['d2g5', 'f6e8'], mine: true,
    });
    expect(w.mechanism).toBe('ignored_threat');
    expect(w.summary).toBe('Their queen was already attacking your pawn on b2, and this move did not save it.');
  });

  it('the protector of the player\'s rook is taken first, then the rook', () => {
    const w = why({
      fenBefore: 'r2q3r/pp3k2/2pbpnp1/5P2/3P2n1/1PN2BP1/7P/R1BQR1K1 b - - 0 18', uci: 'h8h2',
      refutation: ['f3g4', 'g6f5', 'g1h2', 'f6g4', 'h2g2', 'd8f6', 'e1h1'], bestLine: ['g6f5', 'a1a2'], mine: true,
    });
    expect(w.mechanism).toBe('removed_protector');
    expect(w.summary).toBe('This lets them take the only protector of your rook on h2, and then the rook.');
  });
});

describe('why: the bigger half of a mistake is told first', () => {
  const texts = (w: MoveWhy) => w.steps.map((s) => s.text);

  it('a rook that was there to take, and only then the pawn the move loses', () => {
    const w = why({ fenBefore: '6k1/8/P1r5/8/3N4/8/8/K7 w - - 0 1', uci: 'a1b2', refutation: ['c6a6', 'd4f5', 'g8f7'], bestLine: ['d4c6', 'g8f7'], mine: true });
    expect(w).toMatchObject({ kind: 'missed_win', how: 'free_piece' });
    expect(texts(w)).toEqual(['You could have won their rook with knight takes rook on c6. Nothing protects it.', 'You played king to b2 instead, and they win your pawn.']);
  });

  it('about as much either way: the piece he loses comes first', () => {
    const w = why({ fenBefore: '4r1k1/8/2b5/4N3/8/8/8/K7 w - - 0 1', uci: 'a1b1', refutation: ['e8e5', 'b1a1', 'g8f7'], bestLine: ['e5c6', 'g8f7'], mine: true });
    expect(w).toMatchObject({ kind: 'loses_material', mechanism: 'ignored_threat' });
    expect(texts(w).at(-1)).toBe('Better was knight takes bishop on c6: the knight moves out of danger and wins their bishop.');
  });

  it('the same rook taken with another piece was not missed', () => {
    const w = why({ fenBefore: '6k1/5b2/2r5/3P4/3N4/8/8/K7 w - - 0 1', uci: 'd5c6', refutation: ['g8g7', 'c6c7', 'g7f6'], bestLine: ['d4c6', 'g8g7'], mine: true });
    expect(w.kind).not.toBe('missed_win');
  });
});

describe('why: what is said to be won is what the told moves win', () => {
  const after1 = (w: MoveWhy) => w.steps.find((s) => s.where === 'after')!.text;
  const before1 = (w: MoveWhy) => w.steps.find((s) => s.where === 'before')!.text;

  it('the pawn that falls first is named, and the rook that falls after it comes second', () => {
    const w = why({ fenBefore: '8/1k5b/8/8/P7/8/2R5/7K w - - 0 1', uci: 'h1g1', refutation: ['b7b6', 'g1h1', 'b6a5', 'h1g1', 'a5a4', 'g1h1', 'h7c2', 'h1g1'], bestLine: ['c2h2', 'h7g8'], mine: true });
    expect(w.summary).toBe('After this move they win your pawn. It starts with king to b6.');
    expect(after1(w)).toBe("After this move they win your pawn. The engine's line: king to b6, then king to h1, then king to a5, then king to g1, then king takes pawn on a4. After that they win a rook too.");
  });

  it('a long line is cut in the middle, never before the take it is about', () => {
    const w = why({ fenBefore: '2k5/8/8/8/P7/8/8/7K w - - 0 1', uci: 'h1g1', refutation: ['c8b7', 'g1h1', 'b7b6', 'h1g1', 'b6a5', 'g1h1', 'a5a4', 'h1g1'], bestLine: ['a4a5', 'c8b7'], mine: true });
    expect(after1(w)).toBe("After this move they win your pawn. The engine's line: king to b7, then king to h1, then king to b6, and a few moves later king takes pawn on a4.");
  });

  it('what the move itself took is what was given for it', () => {
    const w = why({ fenBefore: '8/6p1/3k4/8/N7/8/8/6RK w - - 0 1', uci: 'g1g7', refutation: ['d6c6', 'h1h2', 'c6b5', 'h2h3', 'b5a4', 'h3h4'], bestLine: ['a4c3', 'g7g6'], mine: true });
    expect(w.summary).toBe('After this move they win your knight for a pawn. It starts with king to c6.');
  });

  it('a new queen is named once', () => {
    const now = why({ fenBefore: '8/4P2k/8/8/8/8/8/K7 w - - 0 1', uci: 'a1a2', refutation: ['h7g7', 'a2a3', 'g7h7'], bestLine: ['e7e8q', 'h7g7', 'e8e5'], mine: true });
    expect(before1(now)).toBe('You could have got a new queen with pawn to e8.');
    const takes = why({ fenBefore: '3r4/4P2k/8/8/8/8/8/K7 w - - 0 1', uci: 'a1a2', refutation: ['d8a8', 'a2b2'], bestLine: ['e7d8q', 'h7g7', 'd8d4'], mine: true });
    expect(before1(takes)).toBe('You could have got a new queen with pawn takes rook on d8.');
    const lost = why({ fenBefore: '8/4P1k1/8/8/8/8/8/K7 w - - 0 1', uci: 'a1a2', refutation: ['g7f7', 'a2a3', 'f7e7'], bestLine: ['e7e8q', 'g7h7', 'e8e5'], mine: true });
    expect(before1(lost)).toBe('You could have got a new queen with pawn to e8.');
    expect(after1(lost)).toBe('You played king to a2 instead, and they win your pawn.');
    const later = why({ fenBefore: '8/6k1/8/4P3/8/8/8/K7 w - - 0 1', uci: 'a1a2', refutation: ['g7f7', 'a2a3', 'f7e6'], bestLine: ['e5e6', 'g7h7', 'e6e7', 'h7h6', 'e7e8q', 'h6g5'], mine: true });
    expect(before1(later)).toBe("You could have got a new queen with pawn to e6. The engine's line: pawn to e6, then king to h7, then pawn to e7, then king to h6, then pawn to e8 (a new queen).");
  });
});
