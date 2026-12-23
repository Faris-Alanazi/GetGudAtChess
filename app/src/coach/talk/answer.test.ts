import { describe, expect, it } from 'vitest';
import { noMemory, talker } from '../brain/talk';
import { answerOf, tellsAnswer } from './answer';
import type { CoachQuestion } from './chat';

// White to move: the knight on f3 can take the pawn on e5, the bishop on c4 takes on f7 with check
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
const best: CoachQuestion = { type: 'question', kind: 'best_move', question: 'What would you play here?', fen: FEN, acceptedUci: ['e1g1', 'f3e5'], answerSan: 'O-O' };
// their threat, as if it were their turn: the queen comes to h4... here the scholar's mate, played by White
const threat: CoachQuestion = { type: 'question', kind: 'threat', question: 'What do they threaten?', fen: 'r1bqkbnr/ppp2ppp/2np4/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1', acceptedUci: ['h5f7'], answerSan: 'Qxf7#' };
const safe: CoachQuestion = { type: 'question', kind: 'safe', question: 'Is your knight safe on e5?', fen: FEN, move: 'Nxe5', safe: false };
const talk = talker('straight', noMemory());
const on = (q: CoachQuestion, text: string) => answerOf(text, q, talk);

describe('his answer in words, beside a board', () => {
  it('a move he names counts like the move on the board, right or wrong', () => {
    for (const w of ['castle', 'I would castle', 'castles short', 'O-O']) expect(on(best, w), w).toEqual({ kind: 'move', uci: 'e1g1' });
    for (const w of ['knight takes e5', 'Nxe5', 'the knight takes the pawn on e5', "I'd take on e5 with the knight"]) expect(on(best, w), w).toEqual({ kind: 'move', uci: 'f3e5' });
    expect(on(best, 'bishop takes f7')).toEqual({ kind: 'move', uci: 'c4f7' });
  });
  it('a threat may be said from both sides', () => {
    for (const w of ['queen takes f7', 'the queen takes on f7, mate', 'he takes on f7 with the queen', 'Qxf7']) expect(on(threat, w), w).toEqual({ kind: 'move', uci: 'h5f7' });
  });
  it('yes or no', () => {
    for (const w of ['yes', 'yes, it is safe', 'I think so', 'it is safe']) expect(on(safe, w), w).toEqual({ kind: 'safe', yes: true });
    for (const w of ['no', 'No, it is not', 'not safe', 'no, he takes it']) expect(on(safe, w), w).toEqual({ kind: 'safe', yes: false });
  });
  it('he gives up or leaves it: the question is over', () => {
    for (const q of [best, threat, safe]) for (const w of ['show me', 'I give up', 'skip it', 'tell me the answer', 'next']) expect(on(q, w), w).toEqual({ kind: 'over' });
  });
  it('heard, but no answer yet: he says what is missing, and the question stays', () => {
    expect(on(best, 'the knight')).toEqual({ kind: 'tell', text: 'The knight, yes. Where does it go?', piece: 'n' });
    expect(on(best, 'the queen')).toEqual({ kind: 'tell', text: 'Not the queen. I have another piece in mind.' });
    expect(on({ ...best, acceptedUci: undefined }, 'the queen')).toEqual({ kind: 'tell', text: 'The queen. Where does it go?', piece: 'q' });
    expect(on(best, 'queen to h5')).toEqual({ kind: 'tell', text: 'Your queen on d1 can\'t get to h5: your own knight on f3 is in the way. Try another one.' });
    expect(on(best, 'wait a second')).toMatchObject({ kind: 'tell' });
    expect(on(best, 'what was the question?')).toEqual({ kind: 'tell', text: best.question });
    // two knights can go to the same square
    const two: CoachQuestion = { ...best, fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPP1PPPP/RN1QKB1R w KQkq - 0 1', acceptedUci: ['b1d2'] };
    expect(on(two, 'knight to d2')).toMatchObject({ kind: 'tell', text: expect.stringMatching(/which one/i) });
  });
  it('the piece first, then where it goes', () => {
    const then = (text: string, piece: 'n' | 'b') => answerOf(text, best, talk, piece);
    expect(then('to d4', 'n')).toEqual({ kind: 'move', uci: 'f3d4' });
    expect(then('takes the pawn', 'n')).toEqual({ kind: 'move', uci: 'f3e5' });
    // another piece after all, and something that is no move
    expect(then('no, castle', 'n')).toEqual({ kind: 'move', uci: 'e1g1' });
    expect(then('queen to e2', 'n')).toEqual({ kind: 'move', uci: 'd1e2' });
    expect(then('give me a hint', 'n')).toBeNull();
    expect(then('show me', 'n')).toEqual({ kind: 'over' });
  });
  it('anything else goes to the coach, and the question stays: a question of his, a hint, no idea, small talk', () => {
    for (const q of [best, threat, safe]) {
      for (const w of ['give me a hint', 'I have no idea', 'why is that a problem?', 'what if I take the pawn?', 'do I do this often?', 'who is better here?', 'thanks', '']) expect(on(q, w), w).toBeNull();
    }
    expect(on(best, 'why not knight takes e5?')).toBeNull();
    expect(on(best, 'maybe castle, or take on e5, I am not sure')).toBeNull();
  });
});

describe('the coach says the answer himself', () => {
  it('then there is nothing left to find', () => {
    for (const t of ['The move was knight takes on e5.', 'Knight takes e5 wins a pawn.', 'Best is castles short: the king is safe.', 'Best is castling short.', 'Castle short now.']) expect(tellsAnswer(t, best), t).toBe(true);
    expect(tellsAnswer('Their threat is queen takes on f7, checkmate.', threat)).toBe(true);
  });
  it('a hint, or another move, leaves the question open', () => {
    for (const t of ['Look at the pawn on e5.', 'Your king still stands in the middle.', 'Bishop takes on f7 loses the bishop.', 'Which knight could take something?']) expect(tellsAnswer(t, best), t).toBe(false);
    expect(tellsAnswer('It is not safe: they take it.', safe)).toBe(false);
    expect(tellsAnswer('Knight takes on e5.', { ...best, acceptedUci: undefined })).toBe(false);
  });
});
