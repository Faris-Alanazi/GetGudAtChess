import { describe, expect, it } from 'vitest';
import { winPercent } from '../../core';
import { evalBarView } from './evalBarView';

// The score bar beside the board: the light part is White's winning chance, and the number at the
// better side's end is the score in pawns from White's side.
describe('the score bar', () => {
  it('fills by the app\'s own winning chance and shows the score from White\'s side', () => {
    const up = evalBarView(winPercent(40));
    expect(up).toMatchObject({ leader: 'white', text: '+0.4' });
    expect(up.white).toBeCloseTo(winPercent(40), 6);
    expect(up.label).toBe('Evaluation: +0.4, White is slightly better (winning chance 54%)');

    const down = evalBarView(winPercent(-150));
    expect(down).toMatchObject({ leader: 'black', text: '−1.5' });
    expect(down.label).toBe('Evaluation: −1.5, Black is better (winning chance 63%)');

    expect(evalBarView(50)).toMatchObject({ white: 50, leader: 'white', text: '0.0', label: 'Evaluation: 0.0, the position is equal' });
    expect(evalBarView(winPercent(300)).label).toContain('White is much better');
    expect(evalBarView(winPercent(-700)).label).toContain('Black is winning');
  });

  it('stops at the ceiling of +10 like the rest of the app', () => {
    expect(evalBarView(winPercent(1500)).text).toBe('+10+');
    expect(evalBarView(winPercent(-1500)).text).toBe('−10+');
    expect(evalBarView(winPercent(1500)).label).toContain('+10 or more');
  });

  it('fills the mating side to the end, whichever way the page gives the sign of the mate', () => {
    // White mates in 3 (the engine's score for a mate is the +-10 ceiling, so White's chance is about 97.5)
    expect(evalBarView(winPercent(undefined, 3), 3)).toMatchObject({ white: 100, leader: 'white', text: 'M3' });
    // Black mates in 3: given from White's side (-3) or from the side to move, Black (+3)
    const black = 100 - winPercent(undefined, 3);
    expect(evalBarView(black, -3)).toMatchObject({ white: 0, leader: 'black', text: '−M3' });
    expect(evalBarView(black, 3)).toMatchObject({ white: 0, leader: 'black', text: '−M3' });
    expect(evalBarView(black, 3).label).toBe('Evaluation: Black can force mate in 3');
  });

  it('shows the result once the board shows checkmate', () => {
    expect(evalBarView(100)).toMatchObject({ white: 100, leader: 'white', text: '1–0' });
    expect(evalBarView(0)).toMatchObject({ white: 0, leader: 'black', text: '0–1' });
  });

  it('shows a level bar and no number while there is no score', () => {
    expect(evalBarView(undefined)).toMatchObject({ white: 50, text: '', label: 'Evaluation: not worked out yet' });
    expect(evalBarView(Number.NaN).text).toBe('');
  });

  it('never needs more than four characters, so the number fits inside the bar', () => {
    for (let cp = -2000; cp <= 2000; cp += 7) expect(evalBarView(winPercent(cp)).text.length, `${cp}`).toBeLessThanOrEqual(4);
    for (let n = 1; n < 100; n++) {
      expect(evalBarView(97.5, n).text.length).toBeLessThanOrEqual(4);
      expect(evalBarView(2.5, -n).text.length).toBeLessThanOrEqual(4);
    }
  });
});
