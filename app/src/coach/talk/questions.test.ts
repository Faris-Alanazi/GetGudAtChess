import { describe, expect, it } from 'vitest';
import { gameQuestions, POSITION_QUESTIONS } from './questions';

describe('the questions beside a board', () => {
  const at = (o: Partial<Parameters<typeof gameQuestions>[0]>) => gameQuestions({ start: false, result: 'loss', ...o });
  it('at the start they are about the whole game, and fit how it ended', () => {
    expect(at({ start: true })[0]).toBe('Why did I lose?');
    expect(at({ start: true, result: 'win' })[0]).toBe('What did I do well?');
    expect(at({ start: true, result: 'draw' })[0]).toBe('Could I have won this?');
  });
  it('on a move they fit the move: a bad one of his, a good one of his, one of the opponent', () => {
    for (const label of ['inaccuracy', 'mistake', 'blunder', 'miss'] as const) expect(at({ mine: true, label })[0], label).toBe('Why was this bad?');
    expect(at({ mine: true, label: 'best' })[0]).toBe('Was this a good move?');
    expect(at({ mine: true })[0]).toBe('Was this a good move?');
    expect(at({ mine: false, label: 'blunder' })[0]).toBe('What do they want?');
  });
  it('never more than three, short enough for one line each', () => {
    const all = [at({ start: true }), at({ start: true, result: 'win' }), at({ start: true, result: 'draw' }), at({ mine: true, label: 'blunder' }), at({ mine: true }), at({}), POSITION_QUESTIONS];
    for (const list of all) {
      expect(list.length).toBeLessThanOrEqual(3);
      for (const q of list) expect(q.length, q).toBeLessThanOrEqual(27);
    }
  });
});
