import { describe, expect, it } from 'vitest';
import type { LeakCause } from '../contracts/types';
import {
  FRAMEWORK, SAFE_QUESTION, askLine, finderOf, groupOf, isUnsafeCheck, kindOfThemes, lineOfCheck,
} from './lines';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// White's rook can take the rook on d8, with check. The knight can jump to e4 quietly.
const ROOKS = '3rk3/8/8/8/8/2N5/8/3RK3 w - - 0 1';
// White's queen takes a free pawn on a7, no check.
const FREE_PAWN = '4k3/p7/8/8/8/8/8/Q3K3 w - - 0 1';
// White's rook gives check from d8, taking nothing.
const CHECK_ONLY = '4k3/8/8/8/8/8/8/3RK3 w - - 0 1';
// White's knight jumps to c3 and attacks both rooks: no capture, no check.
const FORK = '7k/8/8/8/r3r3/8/4N3/6K1 w - - 0 1';
// White's knight steps off the d-file: now the rook behind it attacks the rook on d8.
const UNCOVER = '3r3k/8/8/8/8/3N4/8/3R2K1 w - - 0 1';

describe('the framework: the questions before every move, each with its Safe? line', () => {
  it('has three questions, always in the same order and colours', () => {
    expect(FRAMEWORK.map((l) => l.name)).toEqual(['Threat?', 'Chance?', 'Better?']);
    expect(FRAMEWORK.map((l) => l.n)).toEqual([1, 2, 3]);
    expect(FRAMEWORK.map((l) => l.tone)).toEqual(['red', 'blue', 'green']);
  });

  it('keeps every line short enough to hold in the head, in the first person', () => {
    for (const l of FRAMEWORK) {
      expect(l.question.split(' ').length, l.name).toBeLessThanOrEqual(7);
      expect(l.ask.split(' ').length, l.name).toBeLessThanOrEqual(7);
      expect(l.words.length, l.name).toBeLessThanOrEqual(4);
      expect(l.ask.length + l.words.length, `${l.name} says something`).toBeGreaterThan(0);
      expect(`${l.question} ${l.ask} ${l.words.join(' ')}`, l.name).not.toMatch(/\b(your|you|capture)\b/i);
    }
    expect(SAFE_QUESTION).not.toMatch(/\b(your|you|capture)\b/i);
  });

  it('names what to look for when there is something to win, and when there is not', () => {
    expect(FRAMEWORK[0].ask).toBe('What can they do to me?');
    expect(FRAMEWORK[1].words).toEqual(['Check', 'Take', 'Attack']);
    expect(FRAMEWORK[2].ask).toBe('Compare two. Improve my worst piece:');
    expect(FRAMEWORK[2].words).toEqual(['Castle', 'Take space', 'Trade when ahead', 'Keep their pieces out']);
  });

  it('one question as a line of text, or only its name', () => {
    expect(askLine('threat')).toBe('Threat? What can they do to me?');
    expect(askLine('chance')).toBe('Chance? What can I do to them?');
    expect(askLine('better')).toBe('Better? Is there a better move? Compare two.');
    expect(askLine('chance', true)).toBe('Chance?');
  });

  it('the measured questions: "my move safe" is the Threat? question asked about my own move', () => {
    expect(lineOfCheck('their_move')).toBe('threat');
    expect(lineOfCheck('forcing')).toBe('chance');
    expect(lineOfCheck('my_move_safe')).toBe('threat');
    expect(lineOfCheck('loose_pieces')).toBeNull();
    expect(lineOfCheck(null)).toBeNull();
    expect(isUnsafeCheck('my_move_safe')).toBe(true);
    expect(isUnsafeCheck('their_move')).toBe(false);
    expect(isUnsafeCheck(null)).toBe(false);
  });
});

describe('which question finds a move', () => {
  it('a capture: Chance?, Take', () => {
    expect(finderOf(FREE_PAWN, 'a1a7', {})).toEqual({ line: 'chance', words: ['Take'] });
  });

  it('a check: Chance?, Check', () => {
    expect(finderOf(CHECK_ONLY, 'd1d8', {})).toEqual({ line: 'chance', words: ['Check'] });
  });

  it('a capture that is also a check lights both words', () => {
    expect(finderOf(ROOKS, 'd1d8', {})).toEqual({ line: 'chance', words: ['Check', 'Take'] });
  });

  it('a calm move in a puzzle about attacking: Chance?, Attack', () => {
    expect(finderOf(FORK, 'e2c3', { kind: 'attack' })).toEqual({ line: 'chance', words: ['Attack'] });
  });

  it('moving one piece so that another attacks is an attack too', () => {
    expect(finderOf(UNCOVER, 'd3f4', { kind: 'attack' })).toEqual({ line: 'chance', words: ['Attack'] });
  });

  it('Attack is only said when the move really attacks something new', () => {
    // the knight goes to e4 and attacks nothing; the rook attacked d8 before the move already
    expect(finderOf(ROOKS, 'c3e4', { kind: 'attack' })).toBeNull();
    // the same fork with no word about the puzzle: nothing is named
    expect(finderOf(FORK, 'e2c3', {})).toBeNull();
  });

  it('a move that stops their threat: Threat?', () => {
    expect(finderOf(ROOKS, 'c3e4', { kind: 'defence' })).toEqual({ line: 'threat', words: [] });
    // even when the saving move takes something
    expect(finderOf(ROOKS, 'd1d8', { kind: 'defence' })).toEqual({ line: 'threat', words: [] });
  });

  it('a calm move with no known idea names no question', () => {
    expect(finderOf(START, 'e2e4', {})).toBeNull();
  });

  it('a move that cannot be played names nothing', () => {
    expect(finderOf(START, 'e2e5', { kind: 'attack' })).toBeNull();
    expect(finderOf('not a position', 'e2e4', {})).toBeNull();
    expect(finderOf('not a position', 'e2e4', { cause: 'hung_piece' })).toBeNull();
  });

  it('a move that was not safe: the better move\'s question lights, with the shield', () => {
    expect(finderOf(START, 'e2e4', { cause: 'hung_piece' })).toEqual({ line: 'better', words: [], safe: true });
    expect(finderOf(START, 'e2e4', { cause: 'walked_into_tactic' })).toEqual({ line: 'better', words: [], safe: true });
    expect(finderOf(START, 'e2e4', { cause: 'allowed_mate' })).toEqual({ line: 'better', words: [], safe: true });
    expect(finderOf(FREE_PAWN, 'a1a7', { cause: 'hung_piece' })).toEqual({ line: 'chance', words: ['Take'], safe: true });
  });

  it('a threat the player missed: Threat?, even when the saving move takes something', () => {
    expect(finderOf(START, 'e2e4', { cause: 'missed_threat' })).toEqual({ line: 'threat', words: [] });
    expect(finderOf(ROOKS, 'd1d8', { cause: 'missed_threat' })).toEqual({ line: 'threat', words: [] });
  });

  it('any other costly move of the player\'s own: Chance? when the better move checks or takes, else Better?', () => {
    expect(finderOf(FREE_PAWN, 'a1a7', { cause: 'quiet_mistake' })).toEqual({ line: 'chance', words: ['Take'] });
    expect(finderOf(START, 'e2e4', { cause: 'quiet_mistake' })).toEqual({ line: 'better', words: [] });
    expect(finderOf(START, 'e2e4', { cause: 'opening_slip' })).toEqual({ line: 'better', words: [] });
    // endgames and won games let slip light the better move's question too
    expect(finderOf(START, 'e2e4', { cause: 'endgame_technique' })).toEqual({ line: 'better', words: [] });
    expect(finderOf(START, 'e2e4', { cause: 'conversion_slip' })).toEqual({ line: 'better', words: [] });
    expect(finderOf(CHECK_ONLY, 'd1d8', { cause: 'conversion_slip' })).toEqual({ line: 'chance', words: ['Check'] });
  });

  it('a winning move the player missed: Chance?, with the words the move itself shows', () => {
    expect(finderOf(FREE_PAWN, 'a1a7', { cause: 'missed_shot' })).toEqual({ line: 'chance', words: ['Take'] });
    expect(finderOf(START, 'e2e4', { cause: 'missed_shot' })).toEqual({ line: 'chance', words: [] });
    expect(finderOf(FORK, 'e2c3', { cause: 'missed_shot' })).toEqual({ line: 'chance', words: ['Attack'] });
  });

  it('the precise weak spot decides over the broad kind', () => {
    expect(finderOf(START, 'e2e4', { cause: 'walked_into_tactic', spot: 'threat.ignored' })).toEqual({ line: 'threat', words: [] });
    expect(finderOf(START, 'e2e4', { cause: 'quiet_mistake', spot: 'safe.into_take' })).toEqual({ line: 'better', words: [], safe: true });
    expect(finderOf(START, 'e2e4', { spot: 'chance.later' })).toEqual({ line: 'chance', words: [] });
    expect(finderOf(FORK, 'e2c3', { spot: 'chance.fork' })).toEqual({ line: 'chance', words: ['Attack'] });
    expect(finderOf(START, 'e2e4', { spot: 'better.endgame' })).toEqual({ line: 'better', words: [] });
  });
});

describe('what a puzzle is about, from its kinds', () => {
  it('stopping their threat comes first', () => {
    expect(kindOfThemes(['defence'])).toBe('defence');
    expect(kindOfThemes(['fork', 'defence'])).toBe('defence');
  });

  it('the attacking patterns', () => {
    for (const t of ['fork', 'pin', 'skewer', 'discovered', 'hanging', 'trapped', 'removeDefender'] as const) {
      expect(kindOfThemes([t]), t).toBe('attack');
    }
  });

  it('anything else says nothing about the move', () => {
    for (const t of ['mate1', 'mate2', 'backRank', 'quiet', 'endgame', 'promotion', 'opening', 'other'] as const) {
      expect(kindOfThemes([t]), t).toBeUndefined();
    }
    expect(kindOfThemes([])).toBeUndefined();
  });
});

describe('the question for a kind of mistake, before any move is known', () => {
  const line = (cause: LeakCause) => groupOf({ cause }).line;

  it('each kind of mistake has its question, or none', () => {
    expect(line('hung_piece')).toBe('threat');
    expect(line('walked_into_tactic')).toBe('threat');
    expect(line('allowed_mate')).toBe('threat');
    expect(line('missed_threat')).toBe('threat');
    expect(line('missed_shot')).toBe('chance');
    expect(line('quiet_mistake')).toBe('better');
    expect(line('opening_slip')).toBe('better');
    expect(line('endgame_technique')).toBeNull();
    expect(line('conversion_slip')).toBeNull();
  });

  it('a move that was not safe is marked, and the precise weak spot decides', () => {
    expect(groupOf({ cause: 'hung_piece' })).toEqual({ line: 'threat', unsafe: true });
    expect(groupOf({ spot: 'safe.fork' })).toEqual({ line: 'threat', unsafe: true });
    expect(groupOf({ cause: 'hung_piece', spot: 'threat.ignored' })).toEqual({ line: 'threat', unsafe: false });
    expect(groupOf({ spot: 'better.endgame' })).toEqual({ line: null, unsafe: false });
    expect(groupOf({})).toEqual({ line: null, unsafe: false });
  });
});
