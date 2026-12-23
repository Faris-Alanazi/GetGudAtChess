// The sentences of "How good is each part of my game?" and "Is my training working?".
import { describe, expect, it } from 'vitest';
import type { Headline } from '../contracts/types';
import type { PartChange, PartState } from './parts';
import { averageGame, changeLine, nothingWell, often, quietRow, share, whatItDid, workingLine } from './partWords';

const head = (accuracy: number, blunder: number, mistake: number): Headline => ({ games: 9, accuracy, mistakesPerGame: { inaccuracy: 1, mistake, blunder, miss: 0 }, lossPerGame: 9, unpunishedShare: null });
const leak = (n: number, part: number) => ({ leak: { n, share: part } });

describe('the sentences about the parts of his game', () => {
  it('an average game, with and without the players he faces', () => {
    expect(averageGame({ you: head(71.6, 1.48, 1.9), they: head(68.2, 1.8, 2) })).toBe('In an average game: 72% accuracy, 1.5 blunders and 1.9 mistakes. The players you face: 68%, 1.8 and 2.0.');
    expect(averageGame({ you: head(71.6, 1.48, 1.9), they: null })).toBe('In an average game: 72% accuracy, 1.5 blunders and 1.9 mistakes.');
  });
  it('what a kind of mistake did, or how often it came up when it decided no game', () => {
    expect(whatItDid({ ...leak(47, 12), decided: 19 }, 100)).toBe('It decided 19 lost games in the last 3 months');
    expect(whatItDid({ ...leak(3, 2), decided: 1 }, 100)).toBe('It decided 1 lost game in the last 3 months');
    expect(whatItDid({ ...leak(1, 2), decided: 0 }, 80)).toBe('1 time in your latest 80 games');
  });
  it('how often, and its part of all he loses', () => {
    expect(often(leak(47, 12.4), 100)).toBe('47 times in your latest 100 blitz and rapid games. That is 12% of all the winning chance your mistakes gave away.');
    expect(share(leak(1, 0.4))).toBe('under 1%');
  });
  it('a real change names the month, the speed and both numbers', () => {
    const c = { speed: 'rapid', month: { from: new Date(2026, 11, 1).getTime() }, item: { name: 'Losses on the clock', unit: 'percent', from: 5.8, to: 28.6, verdict: 'worse' } } as unknown as PartChange;
    expect(changeLine(c)).toMatch(/^Worse in \S+: losses on the clock 29% in rapid, 6% before\.$/);
  });
});

describe('quietRow: the parts without a word of their own', () => {
  const of = (...states: PartState[]) => states.map((state) => ({ state }));
  it('says how they stand, and only that', () => {
    expect(quietRow(of('same', 'same'), 12, true)).toEqual({ title: 'The other 2 parts', sub: 'About like the players you face' });
    expect(quietRow(of('same', 'unknown'), 12, true).sub).toBe('About like the players you face, or too few games to say');
    expect(quietRow(of('unknown', 'unknown'), 12, true).sub).toBe('Too few games to say');
  });
  it('before the comparison is done, and when nothing stands out', () => {
    expect(quietRow(of('unknown', 'unknown'), 2, false)).toEqual({ title: 'All 2 parts', sub: 'Not compared yet' });
  });
});

describe('nothingWell: no part is clearly better than theirs', () => {
  const of = (...states: PartState[]) => states.map((state) => ({ state }));
  it('because he plays like them, or because there are too few games', () => {
    expect(nothingWell(of('same', 'same', 'work', 'unknown'))).toBe('Nothing stands out yet. You play most parts of the game like the players you face.');
    expect(nothingWell(of('same', 'unknown', 'unknown', 'unknown'))).toBe('Too few games to say yet.');
  });
});

describe('workingLine: is my training working?', () => {
  const of = (...v: [string, Parameters<typeof workingLine>[0][number]['verdict']][]) => workingLine(v.map(([name, verdict]) => ({ name, verdict })));
  it('only says yes when a mistake clearly comes up less often', () => {
    expect(of(['Allowing a fork', 'less'], ['Allowing a fork', 'open'], ['Missing a fork', 'early'])).toBe('Yes: “Allowing a fork” comes up less often now.');
    expect(of(['Allowing a fork', 'less'], ['Missing a fork', 'less'], ['Allowing checkmate', 'more'])).toBe('Yes: 2 of the mistakes you trained come up less often now. But “Allowing checkmate” comes up more often.');
    expect(of(['Allowing checkmate', 'more'])).toBe('Not yet: “Allowing checkmate” comes up more often now.');
  });
  it('says plainly when nothing can be said', () => {
    expect(of(['Allowing a fork', 'open'], ['Missing a fork', 'early'])).toBe('No clear change yet.');
    expect(of(['Allowing a fork', 'early'], ['Missing a fork', 'early'])).toBe('Too early to say.');
  });
});
