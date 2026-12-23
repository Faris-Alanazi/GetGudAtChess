// Does a sentence of the coach say this move of the player's? The table holds the ways a coach says one, and the sentences
// about the same squares and pieces that say no move of his.
import { describe, expect, it } from 'vitest';
import { movesSaid, saysMove } from './saysMove';

const KNIGHT = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';   // their knight stands on d4
const says = (fen: string, uci: string, last?: { to: string; took: boolean }) => (x: string) => saysMove(x, fen, uci, last);

describe('a move that takes', () => {
  const f = says(KNIGHT, 'f3d4');
  it.each(['Nxd4 was better.', 'You could take the knight on d4.', 'Your knight takes on d4.', 'Better is knight to d4.', 'Take their knight.', 'You can take that knight.', 'The knight on d4 can be taken.',
    'Their knight on d4 can simply be taken.', 'Just take on d4.', 'Capture on d4 with your knight.', 'Try f3 to d4.', 'Look, your knight can capture on d4.', 'They left it alone, so take on d4.', 'Their last move lets you take on d4.',
    'What about knight takes d4?', 'You win a piece with Nxd4.'])('says it: %s', (x) => expect(f(x)).toBe(true));
  it.each(['Their knight on d4 looks at your queen side.', 'The queen comes to g5.', 'Your knight on e5 has no protector.', 'They took on d4.', 'Their knight went to d4.', 'What does the knight on d4 want?', 'They want to take on f3.',
    'Can they take your knight on f3?', 'Your knight on f3 is attacked.', 'Take your time.', 'Look for a check, a take or an attack.', 'You can take it back.', 'Which of your pieces can take something?'])('does not: %s', (x) => expect(f(x)).toBe(false));
});

describe('a quiet move', () => {
  const START = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  it.each(['Play Nf3.', 'Your knight can go to f3.', 'Bring the knight out to f3.', 'Put your knight on f3.', 'A knight on f3 would attack that pawn.', 'Knight to f3 attacks the pawn.', 'Move it to f3.', 'Go to f3 with it.', 'g1 to f3 looks good.', 'White plays knight to f3 here.'])(
    'says it: %s', (x) => expect(says(START, 'g1f3')(x)).toBe(true));
  it.each(['Their knight can go to f6.', 'Your pawn on e4 is safe.', 'Which knight is not out yet?', 'Black wants knight to f6.', 'Look at f3.', 'The square f3 is empty.'])('does not: %s', (x) => expect(says(START, 'g1f3')(x)).toBe(false));
  it('a pawn goes by its square alone', () => {
    const f = says('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'd2d4');
    for (const x of ['Play d4 instead.', 'The pawn to d4 was good.', 'Push your pawn to d4.', '1. d4 is the main move.', 'Try d4.', 'Start with d4.', 'd4 is a good move.', 'I would choose d4.']) expect([x, f(x)]).toEqual([x, true]);
    for (const x of ['Your king is not safe.', 'They want to play d5.', 'Your pawn on d2 can move two squares.', 'Your queen looks at d4.']) expect([x, f(x)]).toEqual([x, false]);
  });
});

describe('castling, taking back, a new queen', () => {
  const CASTLE = 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  it('castling', () => {
    for (const x of ['Just castle.', 'O-O is best.', 'You can castle now.', 'Castling brings your king to safety.', 'Castle short.']) expect([x, saysMove(x, CASTLE, 'e1g1')]).toEqual([x, true]);
    for (const x of ['They have already castled.', 'They want to castle too.', 'Black castles next.', 'Your king is still in the middle.']) expect([x, saysMove(x, CASTLE, 'e1g1')]).toEqual([x, false]);
  });
  it('taking back, when they have just taken there', () => {
    const fen = 'r1bqkbnr/ppp2ppp/2p5/4p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';   // nothing to take back here
    expect(saysMove('Take back.', fen, 'f3e5', { to: 'c6', took: true })).toBe(false);
    const back = 'rnbqkbnr/ppp1pppp/8/8/4p3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 3';   // they took on e4
    for (const x of ['Take back.', 'Just take it back.', 'Recapture with the knight.', 'You can take back first.', 'You should recapture.']) expect([x, saysMove(x, back, 'c3e4', { to: 'e4', took: true })]).toEqual([x, true]);
    expect(saysMove('You can take the move back.', back, 'c3e4', { to: 'e4', took: true })).toBe(false);
  });
  it('a new queen', () => {
    const fen = '8/3P4/8/8/8/5k2/8/3K4 w - - 0 1';
    for (const x of ['Make a new queen.', 'Promote the pawn.', 'd8=Q wins.', 'Push the pawn to d8.']) expect([x, saysMove(x, fen, 'd7d8q')]).toEqual([x, true]);
    expect(saysMove('Your pawn is one step away.', fen, 'd7d8q')).toBe(false);
  });
});

describe('all the moves a sentence says', () => {
  it('names each of them, and none of theirs', () => {
    expect(movesSaid('Knight takes on e5, or castle.', KNIGHT).sort()).toEqual(['e1g1', 'f3e5']);
    expect(movesSaid('They want to take on f3.', KNIGHT)).toEqual([]);
    expect(movesSaid('What is their knight on d4 looking at?', KNIGHT)).toEqual([]);
  });
  it.each([
    ['Bishop to g5 would pin that knight.', ['c1g5']], ['Jump into d5.', ['c3d5', 'c4d5']], ['Knight d5 is strong.', ['c3d5']], ['Bishop g5, then knight d5.', ['c1g5', 'c3d5']], ['h3 first.', ['h2h3']], ['I like h3 here.', ['h2h3']],
    ['Stop their bishop with h3.', ['h2h3']], ['A quiet move like h3 is fine.', ['h2h3']], ['After h3 the bot has no g4 any more.', ['h2h3']], ['It is time for d4.', ['d3d4']], ['Open the center with d4.', ['d3d4']], ['Push the d pawn.', ['d3d4']],
    ['Let the rook go to e1.', ['f1e1']], ['Kick it with a knight on a4.', ['c3a4']], ['Queen to e2 connects the rooks.', ['d1e2']], ['Your knight belongs on d5.', ['c3d5']], ['Trade the bishop on f7.', ['c4f7']], ['Go to d5.', ['c3d5', 'c4d5']],
    ['Their knight can come to d4 next.', []], ['The bot can put a knight on d4.', []], ['Your queen protects the knight on f3.', []], ['Your bishop on c4 looks at f7.', []], ['Their knight on f6 protects d5.', []], ['The bishop on c1 has not moved yet.', []],
    ['You castled early, good.', []], ['They could come to g4 with the bishop.', []], ['Do you see that d5 is guarded once?', []], ['Your knight looks at d5.', []], ['Your knight on c3 guards d5.', []], ['The knight from c3 is your best piece.', []],
  ] as [string, string[]][])('%s', (x, moves) => {
    expect(movesSaid(x, 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7').sort()).toEqual(moves);
  });
  it('a position it cannot read has none', () => {
    expect(movesSaid('Knight to f3.', 'nonsense')).toEqual([]);
    expect(saysMove('Knight to f3.', KNIGHT, 'a1a8')).toBe(false);
  });
});
