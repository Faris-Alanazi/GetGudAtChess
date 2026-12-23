// The bot's levels are named after the people the player meets, so the names must be true for every player.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { BOT_LEVELS } from '../core';
import { MATCH, botWords, evenLevel, opponentsLoss } from './botMatch';

const LEVELS = BOT_LEVELS.map((b) => b.level);
const names = (theirs: number | null) => LEVELS.map((l) => botWords(l, theirs).name);

const game = (i: number, o: Partial<GameRecord> = {}) => ({ id: `g${i}`, source: 'chesscom', speed: 'rapid', plyCount: 60, playedAt: i, ...o }) as GameRecord;
const move = (loss: number, o: Partial<MoveRecord> = {}) => ({ isPlayer: false, decided: false, moveNumber: 12, loss, ...o }) as MoveRecord;
const analysed = (games: GameRecord[], moves: (g: GameRecord) => MoveRecord[]) => Object.fromEntries(games.map((g) => [g.id, { gameId: g.id, moves: moves(g) } as GameAnalysis]));
const many = (n: number, o: Partial<GameRecord> = {}, from = 0) => Array.from({ length: n }, (_, i) => game(from + i, o));

describe('how well the people he meets play', () => {
  it('is what their own moves give away: not his, not in a decided game, not in the opening or a long endgame', () => {
    const games = many(10);
    const moves = [move(4), move(8), move(90, { isPlayer: true }), move(90, { decided: true }), move(90, { moveNumber: 5 }), move(90, { moveNumber: 36 })];
    expect(opponentsLoss(games, analysed(games, () => moves))).toBe(6);
  });

  it('comes from real people only: games against the bot, bullet and games with help are left out', () => {
    const real = many(10);
    const other = [...many(20, { source: 'app' }, 100), ...many(20, { speed: 'bullet' }, 200), ...many(20, { coached: true }, 300)];
    const all = [...real, ...other];
    expect(opponentsLoss(all, analysed(all, (g) => [move(real.includes(g) ? 5 : 50)]))).toBe(5);
  });

  it('is as it is now: the newest games', () => {
    const old = many(200);
    const recent = many(MATCH.latest, {}, 1000);
    const all = [...old, ...recent];
    expect(opponentsLoss(all, analysed(all, (g) => [move(g.playedAt >= 1000 ? 3 : 9)]))).toBe(3);
  });

  it('is not said before enough games are analysed', () => {
    const games = many(MATCH.least);
    expect(opponentsLoss(games, analysed(games.slice(1), () => [move(5)]))).toBeNull();
    expect(opponentsLoss(games, analysed(games, () => []))).toBeNull();
    expect(opponentsLoss([], {})).toBeNull();
  });
});

describe('the names of the levels', () => {
  it('against people who give away 5.4 to 6.9 points a move, level 1 is the even match and the rest gets harder', () => {
    for (const theirs of [5.4, 5.7, 6, 6.5, 6.9]) {
      expect(evenLevel(theirs), String(theirs)).toBe(1);
      expect(names(theirs), String(theirs)).toEqual(['Even match', 'Step up', 'Hard', 'Very hard', 'Punishing', 'Rarely slips', 'Nearly perfect', 'Full strength']);
    }
    expect(botWords(2, 6).note).toBe('Gives away less than the people you meet. The next step when level 1 gets easy.');
  });

  it('moves up with stronger opponents', () => {
    expect(names(3.5)).toEqual(['Easier', 'Even match', 'Step up', 'Hard', 'Very hard', 'Punishing', 'Nearly perfect', 'Full strength']);
    expect(names(1.7).slice(0, 5)).toEqual(['Much easier', 'Much easier', 'Easier', 'Even match', 'Step up']);
    expect(botWords(5, 1.7).note).toBe('Gives away less than the people you meet. The next step when level 4 gets easy.');
  });

  it('says so when even the easiest level is stronger than the people he meets', () => {
    expect(evenLevel(9)).toBeNull();
    expect(botWords(1, 9)).toEqual({ name: 'Step up', note: 'Gives away less than the people you meet.' });
  });

  it('says nothing about people he meets while that is not known', () => {
    for (const l of LEVELS) expect(Object.values(botWords(l, null)).join(' ')).not.toMatch(/you meet|Even/);
    expect(new Set(names(null)).size).toBe(8);
  });

  it('claims only what the numbers hold, for every kind of opponent', () => {
    const claims: [RegExp, (share: number) => boolean][] = [
      [/more than twice/, (s) => s > 2], [/away more than the/, (s) => s > 1], [/about as well/, (s) => s >= 0.7 && s <= 1.4],
      [/away less than the/, (s) => s < 1], [/less than half/, (s) => s < 1 / 2], [/less than a third/, (s) => s < 1 / 3], [/less than a fifth/, (s) => s < 1 / 5],
      [/Much too strong/, (s) => s < 1 / 8],
    ];
    let seen = 0;
    for (let theirs = 0.4; theirs < 15; theirs += 0.05) {
      expect(names(theirs).filter((n) => n === 'Even match').length, String(theirs)).toBeLessThanOrEqual(1);
      for (const { level, loss } of BOT_LEVELS) {
        for (const [words, holds] of claims) {
          if (!words.test(botWords(level, theirs).note)) continue;
          seen++;
          expect(holds(loss / theirs), `level ${level} against ${theirs.toFixed(2)}`).toBe(true);
        }
      }
    }
    expect(seen).toBeGreaterThan(1500);
  });

  it('never gets easier from one level to the next', () => {
    const order = ['Much easier', 'Easier', 'Even match', 'Step up', 'Hard', 'Very hard', 'Punishing', 'Rarely slips', 'Nearly perfect', 'Full strength'];
    for (let theirs = 0.4; theirs < 15; theirs += 0.05) {
      const at = names(theirs).map((n) => order.indexOf(n));
      expect(at.includes(-1)).toBe(false);
      expect([...at].sort((a, b) => a - b), theirs.toFixed(2)).toEqual(at);
    }
  });
});
