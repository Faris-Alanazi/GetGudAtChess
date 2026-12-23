// The coach draws what it names, and speaks in words instead of move codes.
import { describe, expect, it } from 'vitest';
import { notationToWords } from '../../src/coach/protocol';
import { takeSentences } from './check';
import { addMark, drawingFor, markOf, type DrawContext, type MarkBook } from './drawing';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function ctxOf(fens: DrawContext['positions'], book: MarkBook = {}, extra: Partial<DrawContext> = {}): DrawContext {
  return { positions: fens, mark: (f, s) => markOf([book], f, s), him: 'w', ...extra };
}

describe('a sentence becomes a drawing', () => {
  it('draws a move written in notation, coloured by the facts', () => {
    const book: MarkBook = {};
    addMark(book, START, 'Nf3', 'good');
    addMark(book, START, 'Na3', 'bad');
    const d = drawingFor('Nf3 is better than Na3.', ctxOf([{ fen: START }], book));
    expect(d?.arrows).toEqual([{ from: 'g1', to: 'f3', color: 'green' }, { from: 'b1', to: 'a3', color: 'red' }]);
    expect(d?.fens).toEqual([START]);
  });

  it('draws moves said in words, castling and "the knight on b1"', () => {
    expect(drawingFor('The knight goes to f3.', ctxOf([{ fen: START }]))?.arrows).toEqual([{ from: 'g1', to: 'f3', color: 'blue' }]);
    const castle = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
    expect(drawingFor('You can castle short now.', ctxOf([{ fen: castle }]))?.arrows).toEqual([{ from: 'e1', to: 'g1', color: 'blue' }]);
    const twoKnights = '4k3/8/8/8/8/8/8/1N3N1K w - - 0 1';
    // two knights can go to d2: no arrow (it could be the wrong one), only the square
    const amb = drawingFor('The knight goes to d2.', ctxOf([{ fen: twoKnights }]));
    expect(amb?.arrows).toEqual([]);
    expect(amb?.squares).toEqual([{ square: 'd2', color: 'yellow' }]);
    expect(drawingFor('The knight on b1 goes to d2.', ctxOf([{ fen: twoKnights }]))?.arrows).toEqual([{ from: 'b1', to: 'd2', color: 'blue' }]);
  });

  it('colours the opponent\'s threat red and the player\'s own unknown move blue', () => {
    const book: MarkBook = {};
    const flipped = START.replace(' w ', ' b ');
    addMark(book, flipped, 'Nf6', 'threat');
    const d = drawingFor('Your opponent wants knight to f6.', ctxOf([{ fen: START }], book));
    expect(d?.arrows).toEqual([{ from: 'g8', to: 'f6', color: 'red' }]);
    expect(drawingFor('Your opponent can play knight to c6.', ctxOf([{ fen: START }]))?.arrows[0].color).toBe('blue');
  });

  it('draws nothing for an illegal move or a false piece', () => {
    expect(drawingFor('Now Qh5 wins.', ctxOf([{ fen: START }]))).toBeUndefined();
    expect(drawingFor('The queen goes to h4.', ctxOf([{ fen: START }]))).toBeUndefined();
    expect(drawingFor('Your knight on e5 is strong.', ctxOf([{ fen: START }]))).toBeUndefined();
    expect(drawingFor('Your knight on g1 still sleeps.', ctxOf([{ fen: START }]))?.squares).toEqual([{ square: 'g1', color: 'yellow' }]);
    expect(drawingFor('Look at f7.', ctxOf([{ fen: START }]))?.squares).toEqual([{ square: 'f7', color: 'yellow' }]);
  });

  it('picks the position of the line where the move is played, and the move that led to the board', () => {
    const d = drawingFor('Black answers with the pawn to e5.', ctxOf([{ fen: START }, { fen: AFTER_E4 }]));
    expect(d?.fens).toEqual([AFTER_E4]);
    expect(d?.arrows).toEqual([{ from: 'e7', to: 'e5', color: 'blue' }]);
    // a move that is already on the board gets no arrow (it would start on the empty square the piece left): its piece is pointed at
    const came = drawingFor('You played pawn to e4.', ctxOf([{ fen: AFTER_E4, cameFrom: { from: 'e2', to: 'e4', san: 'e4', fenBefore: START } }]));
    expect(came?.arrows).toEqual([]);
    expect(came?.squares).toEqual([{ square: 'e4', color: 'blue' }]);
  });

  it('draws "the better move" on the position before the player\'s move when the board is after it', () => {
    const book: MarkBook = {};
    addMark(book, START, 'd4', 'good');
    const after = { fen: AFTER_E4, ply: 1, cameFrom: { from: 'e2', to: 'e4', san: 'e4', fenBefore: START } };
    const d = drawingFor('The better move was pawn to d4.', ctxOf([after, { fen: START, ply: 0 }], book));
    expect(d).toEqual({ arrows: [{ from: 'd2', to: 'd4', color: 'green' }], squares: [], fens: [START], ply: 0 });
    expect(drawingFor('You played pawn to e4.', ctxOf([after, { fen: START, ply: 0 }], book))?.fens).toEqual([AFTER_E4]);
  });

  it('prefers the move just played, and never draws a later move on the board before it', () => {
    // 1... d5 2. e4: Black's pawn on d5 could also go to e4 (by taking), but "you played pawn to e4" is White's move just played
    const beforeE4 = 'rnbqkbnr/ppp1pppp/8/3p4/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 2';
    const afterE4 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    const pos = { fen: afterE4, cameFrom: { from: 'e2', to: 'e4', san: 'e4', fenBefore: beforeE4 } };
    const played = drawingFor('You played pawn to e4.', ctxOf([pos]));
    expect(played?.arrows).toEqual([]);
    expect(played?.squares).toEqual([{ square: 'e4', color: 'blue' }]);
    // black to move: c6 is black's move on the board; f4 only works for White "if it were their move": not drawn
    expect(drawingFor('Black can play pawn to c6 and then pawn to f4.', ctxOf([{ fen: afterE4 }]))?.arrows).toEqual([{ from: 'c7', to: 'c6', color: 'blue' }]);
  });

  it('keeps "a Threat? moment" in one sentence', () => {
    expect(takeSentences('This was a Threat? moment. Next one.', true).sentences).toEqual(['This was a Threat? moment.', 'Next one.']);
    expect(takeSentences('Why? Look here.', true).sentences).toEqual(['Why?', 'Look here.']);
  });

  it('the name of a question goes with what is said about it', () => {
    expect(takeSentences('Threat? Their bishop looks at f2. Castle first.', true).sentences).toEqual(['Threat? Their bishop looks at f2.', 'Castle first.']);
    expect(takeSentences('Safe?\nThe knight on d4 has no guard.', true).sentences).toEqual(['Safe? The knight on d4 has no guard.']);
    expect(takeSentences('Look first. Chance? What can you take?', true).sentences).toEqual(['Look first.', 'Chance? What can you take?']);
    // while it still comes in, the name waits for the rest
    expect(takeSentences('Threat? Their bis', false)).toEqual({ sentences: [], rest: 'Threat? Their bis' });
    // nothing follows: then it stands alone
    expect(takeSentences('Which one did you skip? Threat?', true).sentences).toEqual(['Which one did you skip?', 'Threat?']);
  });

  it('little pictures are left out, and one alone is no sentence', () => {
    expect(takeSentences('Nice one! 😄', true).sentences).toEqual(['Nice one!']);
    expect(takeSentences('That hurt 😬. Look at f2. ♟️', true).sentences).toEqual(['That hurt.', 'Look at f2.']);
    expect(takeSentences('...', true).sentences).toEqual([]);
  });

  it('ends a sentence at a number followed by a line break', () => {
    expect(takeSentences('It went from 65 to 54.\n\nCastle next.', true).sentences).toEqual(['It went from 65 to 54.', 'Castle next.']);
    expect(takeSentences('After 12. Nf3 you are fine.', true).sentences).toEqual(['After 12. Nf3 you are fine.']);
    for (const s of ['After 12. O-O you are fine.', 'Then 7. ...Nf6 is best.', 'It is 9. Qxd5+, and he is lost.', 'Play 4. e5 here.', 'White has 5. Bb5+ now.']) expect(takeSentences(s, true).sentences).toEqual([s]);
  });
  it('a number at the end of a sentence ends it, also while the text still comes in', () => {
    expect(takeSentences('Your rating is 1287. You trained once.', true).sentences).toEqual(['Your rating is 1287.', 'You trained once.']);
    expect(takeSentences('It was move 24. "Bad" is too hard a word.', true).sentences).toHaveLength(2);
    // half a word says nothing yet: "N" could become "Nf3" or "Now"
    expect(takeSentences('Your rating is 1287. N', false)).toEqual({ sentences: [], rest: 'Your rating is 1287. N' });
    expect(takeSentences('Your rating is 1287. Now it', false)).toEqual({ sentences: ['Your rating is 1287.'], rest: ' Now it' });
    expect(takeSentences('After 12. Nf3 it', false)).toEqual({ sentences: [], rest: 'After 12. Nf3 it' });
  });
});

describe('words, not notation', () => {
  it('turns move codes into words for showing and speaking', () => {
    expect(notationToWords('After 12. Nf3 you are fine.')).toBe('After move 12, knight to f3 you are fine.');
    expect(notationToWords('Bxf7+ wins a pawn.')).toBe('Bishop takes on f7, check wins a pawn.');
    expect(notationToWords('1. e4 is fine.')).toBe('Move 1, pawn to e4 is fine.');
    expect(notationToWords('Then O-O keeps the king safe.')).toBe('Then castling short keeps the king safe.');
    // the one move that is a verb: in the form the words before it want
    for (const [code, words] of [
      ['Your king runs into O-O-O.', 'Your king runs into castling long.'], ['Better was O-O.', 'Better was castling short.'], ['O-O was better.', 'Castling short was better.'],
      ['Play O-O now.', 'Castle short now.'], ['He played O-O too early.', 'He castled short too early.'], ['White O-O next.', 'White castles short next.'],
      ['You can O-O now.', 'You can castle short now.'], ['After 9. O-O you are safe.', 'After move 9, castling short you are safe.'],
    ]) expect(notationToWords(code), code).toBe(words);
    expect(notationToWords('Look at the knight on f3.')).toBe('Look at the knight on f3.');
  });
});
