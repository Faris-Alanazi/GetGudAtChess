import { describe, expect, it } from 'vitest';
import type { LineFacts } from '../../rush/run';
import { lineFacts } from '../../rush/run';
import { netWorth, outcomeWords } from './outcome';

const facts = (youTake: string[], theyTake: string[], more: Partial<LineFacts> = {}): LineFacts => ({ youTake, theyTake, youPromote: [], mate: false, ...more });

describe('how a line ends for him, in one or two short sentences', () => {
  it('says what he wins, or what he gets for what he gives', () => {
    expect(outcomeWords(facts(['rook'], []))).toBe('You win a rook.');
    expect(outcomeWords(facts(['pawn', 'queen', 'pawn'], []))).toBe('You win a queen and two pawns.');
    expect(outcomeWords(facts(['queen'], ['bishop']))).toBe('You get a queen for a bishop.');
    expect(outcomeWords(facts(['bishop', 'knight'], ['rook', 'pawn']))).toBe('You get a bishop and a knight for a rook and a pawn.');
  });
  it('the same piece on both sides is a trade; traded pawns are only named when nothing else happens', () => {
    expect(outcomeWords(facts(['rook'], ['rook']))).toBe('Rooks are traded.');
    expect(outcomeWords(facts(['queen', 'pawn', 'rook'], ['rook', 'pawn', 'queen']))).toBe('Queens and rooks are traded.');
    expect(outcomeWords(facts(['pawn'], ['pawn']))).toBe('Pawns are traded.');
    expect(outcomeWords(facts(['rook', 'pawn'], ['pawn', 'knight']))).toBe('You get a rook for a knight.');
    expect(outcomeWords(facts(['knight', 'pawn', 'queen'], ['queen', 'bishop', 'pawn']))).toBe('Queens are traded. You get a knight for a bishop.');
    expect(outcomeWords(facts(['rook', 'rook', 'queen'], ['rook']))).toBe('Rooks are traded. You win a queen and a rook.');
  });
  it('what he loses: "give" when it was the right move, "lose" when it was not safe', () => {
    expect(outcomeWords(facts([], ['pawn']))).toBe('You give up a pawn.');
    expect(outcomeWords(facts([], ['pawn']), 'lose')).toBe('You lose a pawn.');
    expect(outcomeWords(facts(['knight', 'pawn'], ['queen']), 'lose')).toBe('You lose a queen for a knight and a pawn.');
    expect(outcomeWords(facts(['knight'], ['rook']))).toBe('You give a rook for a knight.');
  });
  it('a pawn that becomes a new piece', () => {
    expect(outcomeWords(facts([], [], { youPromote: ['queen'] }))).toBe('Your pawn becomes a queen.');
    expect(outcomeWords(facts(['bishop'], ['rook', 'pawn'], { youPromote: ['queen'] }))).toBe('You get a new queen and a bishop for a rook and a pawn.');
    expect(outcomeWords(facts([], [], { youPromote: ['queen', 'queen'] }))).toBe('You get two new queens.');
    // the new queen is taken at once and a second pawn becomes one: one pawn is gone
    expect(outcomeWords(facts(['rook'], ['queen'], { youPromote: ['queen', 'queen'] }))).toBe('You get a new queen and a rook for a pawn.');
    expect(outcomeWords(facts(['rook'], ['queen'], { youPromote: ['queen'] }))).toBe('You get a rook for a pawn.');
  });
  it('checkmate says it all, only a piece he gives for it is named', () => {
    expect(outcomeWords(facts(['rook'], [], { mate: true }))).toBe('It ends in checkmate.');
    expect(outcomeWords(facts(['pawn', 'rook'], ['queen'], { mate: true }))).toBe('You give up your queen, and it ends in checkmate.');
    expect(outcomeWords(facts([], ['knight'], { mate: true }))).toBe('You give up a knight, and it ends in checkmate.');
    expect(outcomeWords(facts([], ['pawn'], { mate: true }))).toBe('It ends in checkmate.');
  });
  it('nothing happened: nothing is said', () => {
    expect(outcomeWords(facts([], []))).toBe('');
    expect(outcomeWords(lineFacts('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5']))).toBe('');
  });
  it('what the line is worth to him, in pawns', () => {
    expect(netWorth(facts(['rook', 'pawn'], ['pawn', 'knight']))).toBe(2);
    expect(netWorth(facts([], ['queen'], { youPromote: ['queen'] }))).toBe(-1);
    expect(netWorth(facts([], [], { youPromote: ['queen'] }))).toBe(8);
  });
});
