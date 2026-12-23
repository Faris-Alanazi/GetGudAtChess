import { describe, expect, it } from 'vitest';
import { inTurn } from './queue';

const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

describe('one reply at a time for each conversation', () => {
  it('lets the second message wait for the first, in order', async () => {
    const log: string[] = [];
    const work = (name: string, ms: number) => async () => { log.push(`${name} starts`); await wait(ms); log.push(`${name} ends`); return name; };
    const all = await Promise.all([inTurn('a', work('one', 20)), inTurn('a', work('two', 1)), inTurn('a', work('three', 1))]);
    expect(all).toEqual(['one', 'two', 'three']);
    expect(log).toEqual(['one starts', 'one ends', 'two starts', 'two ends', 'three starts', 'three ends']);
  });

  it('does not let one conversation wait for another', async () => {
    const log: string[] = [];
    await Promise.all([inTurn('b', async () => { await wait(20); log.push('b'); }), inTurn('c', async () => { log.push('c'); })]);
    expect(log).toEqual(['c', 'b']);
  });

  it('goes on after one that failed', async () => {
    const bad = inTurn('d', async () => { throw new Error('no'); });
    const good = inTurn('d', async () => 'fine');
    await expect(bad).rejects.toThrow('no');
    await expect(good).resolves.toBe('fine');
  });
});
