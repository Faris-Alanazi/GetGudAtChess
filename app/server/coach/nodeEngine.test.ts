// The answers of the engine that are kept, so that the next question about the same position needs no new search.
import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../../src/contracts/types';
import { KeptAnswers } from './nodeEngine';

const line = (uci: string): EngineLine => ({ uci, san: uci, win: 50, pv: [uci], depth: 20 });

describe('the last answers of the engine', () => {
  it('are found under the same question only', () => {
    const k = new KeptAnswers(), key = KeptAnswers.key('fen', 300, 3);
    k.put(key, [line('e2e4')], false);
    expect(k.get(key)).toEqual([line('e2e4')]);
    for (const other of [KeptAnswers.key('fen', 300, 1), KeptAnswers.key('fen', 500, 3), KeptAnswers.key('fen', 300, 3, ['e2e4']), KeptAnswers.key('other', 300, 3)]) expect(k.get(other)).toBeUndefined();
  });

  it('a change made to one that was handed out changes nothing', () => {
    const k = new KeptAnswers();
    k.put('a', [line('e2e4')], false);
    const mine = k.get('a')!;
    mine[0].pv.push('e7e5');
    mine.pop();
    expect(k.get('a')).toEqual([line('e2e4')]);
  });

  it('a search that the time cut short is not kept, and an empty one neither', () => {
    const k = new KeptAnswers();
    k.put('cut', [line('e2e4')], true);
    k.put('empty', [], false);
    expect([k.get('cut'), k.get('empty')]).toEqual([undefined, undefined]);
  });

  it('only so many, and those he asks about stay', () => {
    const k = new KeptAnswers();
    for (let i = 0; i < 60; i++) k.put(`${i}`, [line('e2e4')], false);
    k.get('0');
    k.put('new', [line('d2d4')], false);
    expect([k.get('0'), k.get('1'), k.get('new')].map(Boolean)).toEqual([true, false, true]);
  });
});
