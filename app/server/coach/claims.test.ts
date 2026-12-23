// "This attacks that": the coach's claims about the board are checked like its moves.
import { describe, expect, it } from 'vitest';
import { checkSentence, falseClaim, type CheckContext } from './check';

// after 1. e4 e5 2. Nf3 Nc6 3. Bc4 : Black to move
const BEFORE = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
// ... 3... Nd4 : White to move
const AFTER = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('claims about what attacks or protects what', () => {
  it('a true claim passes', () => {
    expect(falseClaim('Their knight on d4 attacks your knight on f3.', [AFTER])).toBeNull();
    expect(falseClaim('Your knight on f3 is attacked by their knight on d4.', [AFTER])).toBeNull();
    expect(falseClaim('Your queen on d1 protects your knight on f3.', [AFTER])).toBeNull();
    expect(falseClaim('Your queen on d1 was protecting your knight on f3, so it was safe.', [AFTER])).toBeNull();
  });

  it('a false claim is stopped, with the reason', () => {
    expect(falseClaim('Their knight on d4 attacks your bishop on c4.', [AFTER]))
      .toBe('It said the knight on d4 attacks the bishop on c4. That is not so on the board. Say only what the facts say.');
    expect(falseClaim('Your queen on d1 protects your bishop on c4.', [AFTER])).toMatch(/protects the bishop on c4/);
    // a piece cannot "attack" its own side's piece, nor "protect" the other side's
    expect(falseClaim('Your queen on d1 attacks your knight on f3.', [AFTER])).not.toBeNull();
  });

  it('a claim about a move is judged on the board after that move', () => {
    // the invented reason that was once said: a knight on d4 attacks neither h5 nor c4
    expect(falseClaim('Knight to d4 attacked their queen on h5 and their bishop on c4 at once.', [BEFORE])).not.toBeNull();
    expect(falseClaim('Knight to d4 attacks their knight on f3.', [BEFORE])).toBeNull();
  });

  it('every named target must be attacked', () => {
    expect(falseClaim('Their knight on d4 attacks your knight on f3 and your bishop on c4.', [AFTER])).not.toBeNull();
    expect(falseClaim('Their knight on d4 attacks your knight on f3 and your pawn on c2.', [AFTER])).toBeNull();
  });

  it('what it cannot read, or what says "not", is left alone', () => {
    expect(falseClaim('Their knight attacks your knight.', [AFTER])).toBeNull(); // no squares named
    expect(falseClaim('Nothing protects your bishop on c4.', [AFTER])).toBeNull();
    expect(falseClaim('Your queen on d1 does not protect your bishop on c4.', [AFTER])).toBeNull();
    expect(falseClaim('Their knight on d4 no longer attacks your bishop on c4.', [AFTER])).toBeNull();
    expect(falseClaim('Look at your knight on f3 and your bishop on c4.', [AFTER])).toBeNull();
  });

  it('a true sentence is not stopped because another piece or another square stood in between', () => {
    // all of these were said, and stopped, in the exam of 23 December
    const [iqp, carlsbad, danger, chance] = [
      'r1bq1rk1/pp2bppp/2n1p3/3n4/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 4 10', 'r1bqrnk1/pp2bppp/2p2n2/3p2B1/3P4/2NBPN2/PPQ2PPP/R4RK1 w - - 2 11',
      'r1b1k2r/1p1p1ppp/p7/q2pP3/Bb1P1P2/8/P2B2PP/R2QK2R w KQkq - 0 14', 'r3kb1r/ppp1p1p1/4b2p/3qNp2/3P4/8/PPP2PPP/R1BQ1RK1 w kq - 4 17',
    ];
    for (const [s, fen] of [
      ['King to f2 was better: your queen stays on d1, guarding your bishop on a4.', danger],
      ['After king to f2 your queen stays on d1 and guards the bishop on a4.', danger],
      ['Play rook to b1, then march your b-pawn up to attack their pawn on c6.', carlsbad],
      ['Rook from a1 to b1, then push the b-pawn to b4 and b5 to hit their pawn on c6 and leave it weak.', carlsbad],
      ['The rook on a1 goes to b1, then pawn to b4 and later b5, to attack their pawn on c6.', carlsbad],
      ['Pawn to c4 attacked their queen and, a few moves later in the engine\'s line, won their bishop on e6.', chance],
      ['Their knight on c6 attacks d4, and your knight on f3 is its bodyguard.', iqp],
    ]) expect(falseClaim(s, [fen]), s).toBeNull();
    // and what is false there is still stopped
    expect(falseClaim('King to f2 guards your bishop on a4.', [danger])).not.toBeNull();
    expect(falseClaim('Pawn to b4 hits their pawn on c6.', [carlsbad])).not.toBeNull();
    expect(falseClaim('Pawn to c4 attacked their queen on d5 and their bishop on e6.', [chance])).not.toBeNull();
    expect(falseClaim('Their knight on c6 attacks your knight on f3, and that is bad.', [iqp])).not.toBeNull();
  });

  it('is part of the sentence check', () => {
    const ctx: CheckContext = { positions: [AFTER], knownPositions: [BEFORE], allowedSans: new Set() };
    expect(checkSentence('Their knight on d4 attacks your knight on f3.', ctx)).toEqual({ ok: true });
    const r = checkSentence('Their knight on d4 attacks your bishop on c4.', ctx);
    expect(r.ok).toBe(false);
    // with the boards of an explanation given, the claim must hold on one of those
    expect(checkSentence('Their knight on d4 attacks your knight on f3.', { ...ctx, claimPositions: [BEFORE] }).ok).toBe(false);
  });
});

describe('whose piece it is', () => {
  // he has White in both; the check is told so for every board
  const his: CheckContext = { positions: [AFTER], knownPositions: [BEFORE], allowedSans: new Set(['Nd4', 'Nxe5', 'Nxc2', 'Bxf7']), himIn: () => 'w' };
  const ok = (s: string, ctx = his) => checkSentence(s, ctx).ok;
  const why = (s: string, ctx = his) => { const r = checkSentence(s, ctx); return r.ok ? '' : r.reason; };

  it('"your" and "their" have to fit the board', () => {
    expect(ok('Your knight on f3 is fine.')).toBe(true);
    expect(ok('Their knight on d4 is strong.')).toBe(true);
    expect(why('Your knight on d4 is strong.')).toBe("The knight on d4 is the opponent's, not the player's.");
    expect(why('Their bishop on c4 looks at f7.')).toBe("The bishop on c4 is the player's, not the opponent's.");
    expect(ok('The knight on d4 is strong.')).toBe(true); // it does not say whose
  });

  it('also with a word in between, and in the long form', () => {
    expect(ok('Your loose knight on d4 falls.')).toBe(false);
    expect(ok('Your loose knight on f3 falls.')).toBe(true);
    expect(ok("Your opponent's knight on d4 is strong.")).toBe(true);
    expect(ok('Your opponent\u2019s knight on f3 is strong.')).toBe(false);
    expect(ok("The opponent's strong knight on f3 waits.")).toBe(false);
  });

  it('the colours are checked everywhere, "your" only where his side is known', () => {
    for (const ctx of [his, { ...his, himIn: undefined }, { ...his, himIn: () => undefined }]) {
      expect(ok("White's knight on f3 waits.", ctx)).toBe(true);
      expect(ok('The black knight on d4 is strong.', ctx)).toBe(true);
      expect(why("Black's knight on f3 waits.", ctx)).toBe('The knight on f3 is white, not black.');
      expect(ok('The white knight on d4 is strong.', ctx)).toBe(false);
    }
    expect(ok('Your knight on d4 is strong.', { ...his, himIn: undefined })).toBe(true);
    expect(ok('Your knight on d4 is strong.', { ...his, himIn: () => 'b' })).toBe(true);
    expect(ok('Your knight on f3 is strong.', { ...his, himIn: () => 'b' })).toBe(false);
  });

  it('two games in one talk: he may have had another side in each', () => {
    const two: CheckContext = { ...his, positions: [], knownPositions: [AFTER, BEFORE], himIn: (f) => (f === AFTER ? 'b' : 'w') };
    expect(ok('Your knight on d4 is strong.', two)).toBe(true); // he had Black there
    expect(ok('Your knight on f3 waits.', two)).toBe(true); // and White here
    expect(ok('Your knight on f3 waits.', { ...two, positions: [AFTER] })).toBe(false); // the first one stands beside the words
  });

  it('a move belongs to the side that can play it', () => {
    expect(ok('Your knight takes on e5.')).toBe(true);
    expect(ok('Their knight takes on c2 with check.')).toBe(true); // not their turn, and still theirs
    expect(why('Your knight takes on c2.')).toBe('"knight takes on c2" is a move of the opponent, not of the player.');
    expect(why('Their bishop takes on f7.')).toBe('"bishop takes on f7" is a move of the player, not of the opponent.');
    expect(ok('Their bishop takes on f7.', { ...his, himIn: undefined })).toBe(true);
    expect(ok('Their bishop takes on f7.', { ...his, himIn: () => 'b' })).toBe(true);
  });

  it('the board he sees decides first, then the rest of the game', () => {
    // his bishop stands on c4 now; in another position of the game a bishop of theirs stood there
    const other = 'rnbqk1nr/pppp1ppp/8/4p3/2b1P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 4';
    expect(ok('Their bishop on c4 is strong.', { ...his, knownPositions: [other] })).toBe(false);
    expect(ok('Their bishop on c4 is strong.', { ...his, positions: [BEFORE.replace('2B1P3', '4P3')], knownPositions: [other] })).toBe(true);
  });

  it('a piece may stand where it comes to in the line that is told', () => {
    // 4. d4, and he has Black: they threaten to take on e5
    const ctx: CheckContext = { positions: ['r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/2N2N2/PPP2PPP/R1BQKB1R b KQkq - 0 4'], knownPositions: [], allowedSans: new Set(), himIn: () => 'b' };
    expect(ok('If your knight on c6 takes back, their knight on f3 takes your knight on e5.', ctx)).toBe(true);
    expect(ok('Their pawn on d4 takes, and then your knight on e5 is attacked.', ctx)).toBe(true);
    expect(ok('If their knight on c6 takes back, your knight on f3 takes their knight on e5.', ctx)).toBe(false); // the sides are mixed up
    expect(ok('Your knight on e5 is strong.', ctx)).toBe(false); // no line is told, and no knight is there
    expect(ok('If your knight on c6 takes back, their knight on f3 takes your knight on h5.', { ...ctx, positions: [START_POSITION] })).toBe(false);
  });

  it('a piece may stand where a move of the facts brings it', () => {
    // "Rook to e1" was the engine's move, and two sentences later the coach speaks of the rook on e1
    const ctx: CheckContext = { positions: ['r1bq1rk1/pp2bppp/2n1p3/3n4/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 4 10'], knownPositions: [], allowedSans: new Set(['Re1']), himIn: () => 'w' };
    expect(ok('Your rook on e1 starts pressing on the e-file.', ctx)).toBe(true);
    expect(ok('That square can become your outpost, and the rook on e1 would back it up.', ctx)).toBe(true);
    expect(ok('Their rook on e1 would back it up.', ctx)).toBe(false); // theirs does not get there
    expect(ok('Your rook on d1 would back it up.', ctx)).toBe(false); // nobody has spoken of it
    expect(ok('Your rook on e1 would back it up.', { ...ctx, allowedSans: new Set() })).toBe(false);
  });

  it('taking back on the same square is not mixed up', () => {
    // after 1. e4 e5 2. Nf3 Nc6: his knight takes on e5, theirs takes back there
    const ctx: CheckContext = { ...his, positions: ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'], knownPositions: [] };
    expect(ok('Your knight takes on e5, and their knight takes on e5.', ctx)).toBe(true);
    // nobody can play it now: it comes later in a line of the engine, and nothing says it is wrong
    expect(ok('In the end their bishop takes on c4.', { ...ctx, allowedSans: new Set(['Bxc4']) })).toBe(true);
  });
});

describe('squares that are not there', () => {
  const ctx: CheckContext = { positions: [AFTER], knownPositions: [], allowedSans: new Set() };
  it('are stopped, and numbers beside words are not', () => {
    expect(checkSentence('Rxa9 wins at once.', ctx)).toMatchObject({ ok: false, reason: 'There is no square a9.' });
    expect(checkSentence('Look at the pawn on h0.', ctx).ok).toBe(false);
    for (const s of ['After move 9 you are fine.', 'You are 9 points ahead.', 'That is a 90% game.', 'In 3 of 9 games.']) expect(checkSentence(s, ctx).ok).toBe(true);
  });
});
