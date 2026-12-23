import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { slippedWin, whyLost } from './losses';

/** A game from his chances alone: his chance at each of his turns, then at the end. He plays White. */
function game(chances: number[], end: number, over: Partial<GameRecord> = {}): { g: GameRecord; a: GameAnalysis } {
  const moves: MoveRecord[] = [];
  chances.forEach((w, i) => {
    const next = i + 1 < chances.length ? chances[i + 1] : end;
    const mine = { ply: 2 * i + 1, moveNumber: i + 1, color: 'white', isPlayer: true, san: `m${i + 1}`, fenBefore: `f${i + 1}`, phase: 'middlegame', winBefore: w, winAfter: next };
    const theirs = { ply: 2 * i + 2, moveNumber: i + 1, color: 'black', isPlayer: false, san: 'x', fenBefore: '', phase: 'middlegame', winBefore: 100 - next, winAfter: 100 - next };
    moves.push(mine as MoveRecord, theirs as MoveRecord);
  });
  return {
    g: { result: 'loss', termination: 'checkmate', ...over } as GameRecord,
    a: { moves, ledger: [{ ply: 3, spot: 'safe.fork', cost: 30 }] } as unknown as GameAnalysis,
  };
}
const why = (chances: number[], end: number, over?: Partial<GameRecord>) => { const x = game(chances, end, over); return whyLost(x.g, x.a)!; };

describe('why a game was lost: one reason', () => {
  it('a clear win that got away: names the turn it started, and the later move that ended it', () => {
    const r = why([50, 60, 80, 85, 55, 50, 15], 5);
    expect(r).toMatchObject({ how: 'slip', move: { moveNumber: 4, from: 85, to: 55 }, final: { moveNumber: 6, from: 50, to: 15 } });
  });
  it('the move that decided it is the one that cost the most, not always the one where the win began to go', () => {
    // 85 → 72 is where it starts; 72 → 20 is what lost the game
    expect(why([50, 80, 85, 72, 20], 5)).toMatchObject({ how: 'slip', move: { moveNumber: 3 }, final: { moveNumber: 4 }, decider: { moveNumber: 4, from: 72, to: 20 } });
    // the first one cost more: it decided the game
    expect(why([50, 80, 85, 45, 20], 5)).toMatchObject({ how: 'slip', move: { moveNumber: 3 }, decider: { moveNumber: 3, from: 85, to: 45 } });
  });
  it('one turn at 75 is a chance, not a win: the big mistake is the reason', () => {
    expect(why([50, 80, 45, 10], 5)).toMatchObject({ how: 'blow', move: { moveNumber: 3, from: 45, to: 10 }, final: null, decider: { moveNumber: 3 } });
  });
  it('the last winning turn lost little: the reason is the biggest drop after it', () => {
    expect(why([80, 82, 76, 72, 30, 10], 5)).toMatchObject({ how: 'slip', move: { moveNumber: 4, from: 72, to: 30 } });
  });
  it('one big mistake from a level game carries its kind', () => {
    expect(why([50, 48, 12], 5)).toMatchObject({ how: 'blow', move: { moveNumber: 2, spot: 'safe.fork' } });
  });
  it('little by little: no single move, the biggest of them is named', () => {
    expect(why([50, 44, 35, 24, 15, 9], 5)).toMatchObject({ how: 'slide', move: { moveNumber: 3, from: 35, to: 24 }, decider: null });
  });
  it('little by little: names a move from the last way down, not an earlier mistake they gave back', () => {
    // 72 → 20 cost the most, but they let him back in; what lost the game came after 48
    expect(why([50, 72, 20, 48, 44, 33, 20, 8], 3)).toMatchObject({ how: 'slide', move: { moveNumber: 6, from: 33, to: 20 } });
    // the way down begins at its highest point, however long it took
    expect(why([50, 30, 45, 62, 58, 49, 44, 38, 30], 25)).toMatchObject({ how: 'slide', move: { moveNumber: 5, from: 58, to: 49 } });
  });
  it('the clock, only while the position was fine', () => {
    expect(why([50, 60, 55], 52, { termination: 'timeout' })).toMatchObject({ how: 'time', move: null, decider: null });
    expect(why([50, 52, 8], 5, { termination: 'timeout' }).how).toBe('blow');
  });
  it('resigning a game that was not lost', () => {
    expect(why([50, 60, 45], 38, { termination: 'resignation' }).gaveUp).toBe(true);
    expect(why([50, 60, 20], 12, { termination: 'resignation' }).gaveUp).toBe(false);
  });
  it('leaving a game that was not lost is not giving up: the connection may have gone', () => {
    expect(why([50, 80, 88], 90, { termination: 'abandoned' })).toMatchObject({ how: 'slip', gaveUp: false, left: true });
    expect(why([50, 60, 20], 12, { termination: 'abandoned' }).left).toBe(false);
    expect(why([50, 60, 45], 38, { termination: 'resignation' }).left).toBe(false);
  });
  it('says nothing about a game that was not lost, or has no moves', () => {
    const x = game([50, 60], 55, { result: 'draw' });
    expect(whyLost(x.g, x.a)).toBeNull();
    expect(whyLost({ result: 'loss', termination: 'resignation' }, { moves: [], ledger: [] } as unknown as GameAnalysis)).toBeNull();
  });
});

describe('a win that got away', () => {
  it('a draw counts, a win does not', () => {
    const d = game([60, 80, 90, 50], 50, { result: 'draw', termination: 'stalemate' });
    expect(slippedWin(d.g, d.a)).toMatchObject({ moveNumber: 3, from: 90, to: 50, fenBefore: 'f3' });
    const w = game([60, 80, 90, 50], 100, { result: 'win' });
    expect(slippedWin(w.g, w.a)).toBeNull();
  });
  it('null when he never had one', () => {
    const x = game([50, 80, 50, 20], 5);
    expect(slippedWin(x.g, x.a)).toBeNull();
  });
});
