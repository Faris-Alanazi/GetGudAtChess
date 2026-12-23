// "Which openings work for me?": the openings he really plays on top, true words about them, and no opening called good or
// bad by luck.
import { describe, expect, it } from 'vitest';
import type { OpeningRow } from '../contracts/types';
import { randomFrom } from './chance';
import { OPENING_MIN, openingHeadline, openingReport, openingWords } from './openingReport';

/** Won, drawn, lost; `after`: his winning chance after move 12 (null: no analysed game got that far). */
const row = (family: string, color: 'white' | 'black', wins: number, draws: number, losses: number, after: number | null = 60): OpeningRow =>
  ({ family, color, wins, draws, losses, games: wins + draws + losses, winAtMove12: after, analysed: after === null ? 0 : wins + draws + losses });
const side = (rows: OpeningRow[], color: 'white' | 'black') => openingReport(rows).sides.find((s) => s.color === color)!;

describe('openingReport', () => {
  const ROWS = [
    row('Italian Game', 'white', 12, 2, 10), row('Vienna Game', 'white', 6, 0, 6), row('Bird Opening', 'white', 5, 0, 5), row('English Opening', 'white', 1, 0, 1), row('Reti Opening', 'white', 0, 1, 0),
    row('French Defense', 'black', 8, 1, 7), row('Petrov\'s Defense', 'black', 2, 0, 1), row('Scandinavian Defense', 'black', 1, 0, 1), row('Alekhine Defense', 'black', 1, 0, 0),
  ];
  it('for each colour: the openings with enough games, and the others apart', () => {
    const w = side(ROWS, 'white');
    expect(w.main.map((r) => r.family)).toEqual(['Italian Game', 'Vienna Game', 'Bird Opening']);
    expect(w.more.map((r) => r.family)).toEqual(['English Opening', 'Reti Opening']);
    expect(w.more.every((r) => r.games < OPENING_MIN)).toBe(true);
  });
  it('shows three of a colour also when only one has enough games', () => {
    expect(side(ROWS, 'black').main.map((r) => r.family)).toEqual(['French Defense', 'Petrov\'s Defense', 'Scandinavian Defense']);
  });
  it('points: a win counts 1, a draw a half', () => {
    expect(side([row('Italian Game', 'white', 5, 2, 3)], 'white').main[0].points).toBe(60);
  });
  it('all games of a colour together, the chance after move 12 weighed by its games', () => {
    const w = side([row('Italian Game', 'white', 20, 0, 10, 60), row('Vienna Game', 'white', 5, 0, 5, 40), row('Bird Opening', 'white', 1, 0, 0, null)], 'white');
    expect(w.all).toMatchObject({ games: 41, wins: 26, losses: 15 });
    expect(w.all.winAtMove12).toBeCloseTo(55);
    expect(w.all.points).toBeCloseTo((100 * 26) / 41);
  });
  it('a colour he never had is left out', () => {
    expect(openingReport([row('Italian Game', 'white', 5, 2, 3)]).sides.map((s) => s.color)).toEqual(['white']);
    expect(openingReport([]).sides).toEqual([]);
  });

  it('only a gap that luck hardly makes gets a word', () => {
    const r = openingReport([row('Italian Game', 'white', 30, 0, 30), row('Vienna Game', 'white', 28, 0, 2), row('French Defense', 'black', 12, 0, 13), row('Caro-Kann Defense', 'black', 4, 0, 7)]);
    const v = Object.fromEntries(r.sides.flatMap((s) => s.main).map((x) => [x.family, x.verdict]));
    expect(v).toEqual({ 'Italian Game': 'needs_work', 'Vienna Game': 'strong', 'French Defense': null, 'Caro-Kann Defense': null });
  });
  it('few games never get a word, however they went', () => {
    expect(side([row('Italian Game', 'white', 20, 0, 20), row('Vienna Game', 'white', 0, 0, 9)], 'white').main.map((r) => r.verdict)).toEqual([null, null]);
  });
  it('when every opening scores the same, the page says a word in at most about 1 of 10 cases', () => {
    const rnd = randomFrom(7);
    let spoke = 0;
    for (let i = 0; i < 400; i++) {
      const rows = (['white', 'black'] as const).flatMap((color) => [50, 30, 20, 15, 12, 10].map((n, k) => {
        const wins = Array.from({ length: n }, () => rnd()).filter((x) => x < 0.5).length;
        return row(`Opening ${k}`, color, wins, 0, n - wins);
      }));
      if (openingReport(rows).sides.some((s) => s.main.some((r) => r.verdict))) spoke++;
    }
    expect(spoke / 400).toBeLessThan(0.14);
  });
});

describe('the words', () => {
  const head = (...rows: OpeningRow[]) => openingHeadline(openingReport(rows));
  it('how many of his main openings bring him a better position', () => {
    expect(head(row('A', 'white', 6, 0, 6, 60), row('B', 'white', 6, 0, 6, 51), row('C', 'black', 6, 0, 6, 53))).toBe('After move 12 you stand better in 2 of your 3 main openings.');
    expect(head(row('A', 'white', 6, 0, 6, 60), row('B', 'black', 6, 0, 6, 70))).toBe('After move 12 you stand better in both of your main openings.');
    expect(head(row('A', 'white', 6, 0, 6, 60), row('B', 'black', 6, 0, 6, 70), row('C', 'black', 6, 0, 6, 80))).toBe('After move 12 you stand better in all 3 of your main openings.');
    expect(head(row('A', 'white', 6, 0, 6, 40), row('B', 'black', 6, 0, 6, 45))).toBe('After move 12 you stand better in none of your 2 main openings.');
    expect(head(row('A', 'white', 6, 0, 6, 60))).toBe('After move 12 you stand better in your main opening.');
    expect(head(row('A', 'white', 6, 0, 6, 50))).toBe('After move 12 you do not stand better in your main opening.');
  });
  it('counts the openings on the page, so that he can check it', () => {
    expect(head(row('A', 'white', 6, 0, 6, 60), row('B', 'white', 4, 0, 4, 67), row('C', 'white', 3, 0, 3, 45), row('D', 'white', 2, 0, 2, 70))).toBe('After move 12 you stand better in 2 of your 3 main openings.');
  });
  it('says so when he has played no opening often enough, or none is analysed', () => {
    expect(head(row('A', 'white', 3, 0, 3))).toBe('Too few games in one opening to say much yet.');
    expect(head(row('A', 'white', 6, 0, 6, null))).toBe('Your openings and their points. The engine has not looked at them yet.');
  });
  it('one opening in one line', () => {
    expect(openingWords(row('A', 'white', 26, 5, 18))).toBe('49 games: 26 won, 5 drawn, 18 lost');
    expect(openingWords(row('A', 'white', 1, 0, 0))).toBe('1 game: 1 won');
  });
});
