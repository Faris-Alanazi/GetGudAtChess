// What is known without asking anyone: the numbers that came with the app stay, and a FEN's move counters don't matter.
import { describe, expect, it } from 'vitest';
import { noWorld, type WorldAnswer } from '../contracts/explorer';
import { knownWorld, seedWorld } from './useWorld';

const ok = (games: number): WorldAnswer => ({ ...noWorld('ok'), games });

describe('worldwide numbers already known', () => {
  it('finds a position by what is on the board, whatever its move counters say', () => {
    seedWorld([['8/8/8/8/8/8/8/K6k w - -', ok(7)]]);
    expect(knownWorld('8/8/8/8/8/8/8/K6k w - - 12 40')?.games).toBe(7);
    expect(knownWorld('8/8/8/8/8/8/8/K6k b - - 12 40')).toBeNull();
  });

  it('keeps the first answer for a position', () => {
    seedWorld([['8/8/8/8/8/8/1Q6/K6k w - -', ok(1)]]);
    const first = knownWorld('8/8/8/8/8/8/1Q6/K6k w - - 0 1');
    seedWorld([['8/8/8/8/8/8/1Q6/K6k w - -', ok(2)]]);
    expect(knownWorld('8/8/8/8/8/8/1Q6/K6k w - - 0 1')).toBe(first); // the same object: the page does not draw again
  });
});
