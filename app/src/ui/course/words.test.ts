import { describe, expect, it } from 'vitest';
import type { MapPick } from '../../course/map';
import type { NextStep } from '../../course/shelf';
import type { OpeningDef } from '../../course/types';
import { adviceWords, lastGames, mistakeWords, stepWords } from './words';

const SLAV = { id: 'slav', title: 'Slav', side: 'black' } as unknown as OpeningDef;
const step = (kind: NextStep['kind'], count = 1): NextStep => ({ kind, count, lineId: 'slav-exchange' });

describe('what to do next in an opening', () => {
  it('says how many lines wait, and leads to where they are done', () => {
    expect(stepWords(SLAV, step('refresh', 3), true)).toEqual({ text: '3 lines to refresh', button: 'Refresh', to: '/train/openings/slav?mode=practice' });
    expect(stepWords(SLAV, step('practise'), true)).toEqual({ text: '1 line to practise', button: 'Practise', to: '/train/openings/slav?mode=practice' });
    expect(stepWords(SLAV, step('learn', 8), true)).toEqual({ text: '8 lines to learn', button: 'Learn the next line', to: '/train/openings/slav-exchange' });
    expect(stepWords(SLAV, step('mixed', 12), true)).toEqual({ text: 'Every line learned', button: 'Mixed practice', to: '/train/openings/slav?mode=practice&mixed=1' });
  });

  it('an opening he has not begun starts at its own page, which opens on the plan', () => {
    const planned = { ...SLAV, plans: [{}] } as unknown as OpeningDef;
    expect(stepWords(planned, step('learn', 12), false)).toEqual({ text: 'Starts with the plan', button: 'Start', to: '/train/openings/slav' });
    expect(stepWords(SLAV, step('learn', 12), false).text).toBe('12 lines to learn');
  });
});

describe('the advice of the map', () => {
  const pick: MapPick = { opening: SLAV, known: 'none', side: 'black', san: 'd4', games: 39, share: 0.242, score: 0.41, usual: 0.484, worse: true, few: false };

  it('says which opening, how often he meets the move and how it goes', () => {
    expect(adviceWords(pick)).toBe('You meet 1.d4 in 24% of your games with Black and score 41% there, usually 48%.');
    expect(adviceWords({ ...pick, side: 'white', san: 'c5' })).toContain('You meet 1...c5 in 24% of your games with White');
  });

  it('when it does not go badly: he only has nothing for it yet', () => {
    expect(adviceWords({ ...pick, worse: false })).toBe('You meet 1.d4 in 24% of your games with Black and have nothing for it yet.');
  });

  it('says so when there are few games', () => {
    expect(adviceWords({ ...pick, games: 13, few: true })).toBe('You meet 1.d4 in 24% of your games with Black and score 41% there, usually 48%. Only 13 games so far, so this may change.');
    expect(adviceWords({ ...pick, games: 1, few: true })).toContain('Only 1 game so far');
  });
});

describe('the small sentences', () => {
  it('says how often a trap works in people, not in percent', () => {
    expect(mistakeWords(14.2)).toBe('14 of 100 players make this mistake here.');
    expect(mistakeWords(1.1)).toBe('1 of 100 players makes this mistake here.');
    expect(mistakeWords(0.4)).toBe('Fewer than 1 of 100 players make this mistake here.');
  });

  it('names his last games as he would say it', () => {
    expect([1, 2, 20].map(lastGames)).toEqual(['In your last game here', 'In your last 2 games here', 'In your last 20 games here']);
  });
});
