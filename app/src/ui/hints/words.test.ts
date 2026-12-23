import { describe, expect, it } from 'vitest';
import { HINT_LABEL, hintTitle } from './words';

describe('the words on the two hint buttons', () => {
  it('name the switch and its key, as the other buttons under the board do ("Flip the board (F)")', () => {
    expect(HINT_LABEL).toEqual({ best: 'Show best move', threat: 'Show threat' });
    expect(hintTitle('best')).toBe('Show best move (B)');
    expect(hintTitle('threat')).toBe('Show threat (T)');
  });

  it('say so when the engine had a problem, so a switch that draws nothing is not a mystery', () => {
    expect(hintTitle('best', 'The engine did not start.')).toBe('Show best move (B). The engine had a problem: The engine did not start.');
    expect(hintTitle('threat', 'Out of memory')).toBe('Show threat (T). The engine had a problem: Out of memory.');
  });

  it('say nothing more when there is no problem', () => {
    expect(hintTitle('threat', null)).toBe('Show threat (T)');
    expect(hintTitle('threat', '')).toBe('Show threat (T)');
    expect(hintTitle('best', '   ')).toBe('Show best move (B)');
  });
});
