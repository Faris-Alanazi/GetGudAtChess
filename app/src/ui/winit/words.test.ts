import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../../contracts/types';
import { MATES, type WinResult, type WinTask } from '../../trainer/winit';
import { begin, stopHere, withMove, type WinPlay } from './game';
import { backWords, bestWords, gameWords, howTo, missingWords, nameOf, rowWords, stateWords, stopWords, taskWords, waitingWords } from './words';

const NOW = new Date(2026, 11, 22, 12).getTime();
const DAY = 86_400_000;
const FEN = '8/8/8/3k4/8/8/8/K6R w - - 0 34';
const own: WinTask = { id: 'game:g1', kind: 'game', fen: FEN, color: 'white', gameId: 'g1', ply: 67, moveNumber: 34, chance: 88.4 };
const stale: WinTask = { ...own, id: 'stalemate:g1', kind: 'stalemate' };
const mate: WinTask = { id: 'mate:rook', kind: 'mate', fen: FEN, color: 'white', mate: 'rook' };
const game = { id: 'g1', opponentName: 'somebody', playedAt: NOW - DAY, speed: 'rapid', result: 'loss' } as GameRecord;
const play = (...ucis: string[]): WinPlay => ucis.reduce((p, u) => withMove(FEN, p, u)!, begin());
const result = (over: Partial<WinResult>): WinResult => ({ id: 'x', task: 'game:g1', at: NOW, won: false, how: 'gone', moves: 5, takebacks: 0, ...over });

const said: string[] = [];
const keep = <T,>(x: T): T => { said.push(JSON.stringify(x)); return x; };

describe('what he reads on "Win it"', () => {
  it('a won game that got away, a stalemate, a basic mate', () => {
    expect(keep(taskWords(own, game))).toEqual({ title: 'You were clearly winning here. Win it.', from: `Against somebody, ${gameWords(game).day}. Winning chance: 88%.` });
    expect(keep(taskWords(stale, game)).title).toBe('You gave stalemate here. Checkmate instead.');
    expect(keep(taskWords(mate))).toEqual({ title: 'Checkmate with a rook', from: 'At most 50 moves, and no stalemate.' });
    expect(nameOf('rooks')).toBe('two rooks');
  });
  it('the win is gone: the move, and what it did to his chance', () => {
    const p = stopHere(play('h1h2', 'd5d4', 'h2h3'), { won: false, how: 'gone', turn: 1, before: 84.2, after: 51.7 });
    expect(keep(stopWords(own, p, null))).toEqual({ tone: 'bad', title: 'The win is gone.', text: 'It went with 35. Rh3: your winning chance went from 84% to 52%.' });
  });
  it('a draw says which rule, and which move made it', () => {
    const p = play('h1h2');
    expect(keep(stopWords(stale, stopHere(p, { won: false, how: 'stalemate', turn: 0 }), null))).toEqual({ tone: 'bad', title: 'Stalemate: a draw.', text: 'After 34. Rh2 their king is not in check and has no move left.' });
    for (const how of ['material', 'repetition', 'fifty', 'mated'] as const) expect(keep(stopWords(mate, stopHere(p, { won: false, how, turn: 0 }), null)).text.length).toBeGreaterThan(10);
  });
  it('won: in how many moves, and whether that is his fewest', () => {
    const p = stopHere(play('h1h2', 'd5d4', 'h2h3'), { won: true, how: 'mate' });
    expect(keep(stopWords(own, p, null))).toEqual({ tone: 'good', title: 'Checkmate in 2 moves.', text: 'This time you kept the win to the end.' });
    expect(keep(stopWords(mate, p, null)).text).toBe('Your first one. From now on this is the number to beat.');
    expect(keep(stopWords(mate, p, 5)).text).toBe('Your fewest so far. It was 5.');
    expect(keep(stopWords(mate, p, 2)).text).toBe('As few as your best.');
    expect(keep(stopWords(mate, p, 1)).text).toBe('Your fewest so far is 1.');
    expect(keep(stopWords(mate, { ...p, takebacks: 1 }, 5)).text).toBe('You took a move back, so it does not count for your fewest moves.');
    expect(keep(stopWords(own, stopHere(p, { won: true, how: 'enough' }), null)).title).toBe('Won.');
  });
  it('when it comes back', () => {
    expect(keep(backWords(result({ won: true, how: 'mate' })))).toBe('It comes back in a month.');
    expect(keep(backWords(result({ won: true, how: 'mate', takebacks: 2 })))).toBe('You took a move back, so it comes back in a week.');
    expect(keep(backWords(result({})))).toBe('It comes back tomorrow.');
  });
  it('a row of the list: never tried, not won yet, won', () => {
    expect(stateWords(undefined)).toBeNull();
    expect(keep(stateWords(result({})))).toEqual({ tone: 'warn', text: 'Not won yet' });
    expect(keep(stateWords(result({ won: true, how: 'mate' })))).toEqual({ tone: 'good', text: 'Won' });
    expect(keep(rowWords(own, game))).toBe(`${gameWords(game).day}. Move 34, winning chance 88%`);
    expect(keep(waitingWords(1))).toContain('one more of your games.');
    expect(keep(waitingWords(12))).toContain('12 more of your games.');
  });
  it('a basic mate says how it is done, in three short steps', () => {
    for (const m of MATES) {
      const steps = keep(howTo(m));
      expect(steps).toHaveLength(3);
      for (const s of steps) expect(s.length).toBeLessThan(170);
    }
    // the one that gives stalemates warns of it
    expect(howTo('queen').join(' ')).toContain('stalemate');
    expect(keep(bestWords(null))).toBe('Not done yet');
    expect(keep(bestWords(12))).toBe('Your fewest: 12 moves');
  });
  it('a link to a game that is not in the list says why, calmly', () => {
    expect(keep(missingWords('waiting'))).toContain('a few minutes');
    expect(keep(missingWords('unclear')).length).toBeGreaterThan(10);
    expect(keep(missingWords('none')).length).toBeGreaterThan(10);
  });
  it('speaks plainly: no dashes, no exclamation marks, "take" and never "capture"', () => {
    const all = said.join(' ');
    expect(all).not.toMatch(/ [–—-] |—|!|captur|null|undefined|NaN/i);
  });
});
