import { describe, expect, it } from 'vitest';
import { markNumbersLine } from './markNumbers';

const line = (loss: number, label: Parameters<typeof markNumbersLine>[0]['label'], isPlayer = true) =>
  markNumbersLine({ loss, label, isPlayer }, null, false);

describe('markNumbersLine', () => {
  it('best is the engine\'s first choice, whatever it lost', () => {
    expect(line(0, 'best')).toBe(`You lost 0 points of winning chance. The engine's first choice is best.`);
    // the first choice can show a little engine noise and is still best
    expect(line(0.4, 'best')).toBe(`You lost 0.4 points of winning chance. The engine's first choice is best.`);
  });
  it('excellent is any other move losing up to 2', () => {
    expect(line(0.3, 'excellent')).toBe('You lost 0.3 points of winning chance. Any other move losing up to 2 is excellent.');
    expect(line(1.2, 'excellent', false)).toBe('Your opponent lost 1 point of winning chance. Any other move losing up to 2 is excellent.');
    // a loss that rounding would push over a cut-off keeps its decimal
    expect(line(1.8, 'excellent')).toBe('You lost 1.8 points of winning chance. Any other move losing up to 2 is excellent.');
  });
  it('the other marks read as before', () => {
    expect(line(4, 'good')).toContain('More than 2 and up to 5 is good.');
    expect(line(8, 'inaccuracy')).toContain('More than 5 and up to 10 is an inaccuracy.');
    expect(line(15, 'mistake')).toContain('More than 10 and up to 20 is a mistake.');
    expect(line(31, 'blunder')).toBe('You lost 31 points of winning chance. More than 20 is a blunder.');
    expect(line(25, 'miss')).toContain('missed chance');
  });
  it('book, brilliant and great moves get no line', () => {
    expect(markNumbersLine({ loss: 0, label: 'best', isPlayer: true }, null, true)).toBeNull();
    expect(markNumbersLine({ loss: 0, label: 'best', isPlayer: true }, 'brilliant', false)).toBeNull();
  });
  // a move whose loss could not be worked out has no mark: no line, no 'undefined' in the words
  it('a move without a mark gets no line', () => {
    expect(markNumbersLine({ loss: NaN, isPlayer: true }, null, false)).toBeNull();
  });
});
