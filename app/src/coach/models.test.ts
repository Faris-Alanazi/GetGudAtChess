import { describe, expect, it } from 'vitest';
import { CHAT_MODELS, EFFORTS, bestEffort } from '../../server/coach/models';
import { effortName, effortWords, modelWords } from './models';

describe('the names of the models in Settings', () => {
  it('every model the server offers has a sentence of its own, and the standard is called the best teacher', () => {
    const words = CHAT_MODELS.map(modelWords);
    for (const w of words) expect(w).toMatch(/^(Sonnet|Opus|Haiku) \d\.\d: /);
    expect(new Set(words).size).toBe(CHAT_MODELS.length);
    expect(words.map((w) => /the best teacher/.test(w))).toEqual([true, false, false]);
  });
  it('a newer one goes by its own name', () => {
    expect(modelWords('claude-sonnet-6-1')).toBe('Sonnet 6.1');
    expect(modelWords('claude-opus-7')).toBe('Opus 7');
    expect(modelWords('something-else')).toBe('something-else');
  });
});

describe('how long he may think, in Settings', () => {
  const measured = CHAT_MODELS.flatMap((m) => EFFORTS.map((e) => [m, e] as const)).filter(([m, e]) => !(m === 'claude-haiku-5-5' && e === 'max'));
  it('five names, and for every model and level the wait, the price and what it is good for', () => {
    expect(EFFORTS.map(effortName)).toEqual(['Low', 'Medium', 'High', 'Extra high', 'Max']);
    // the one that never got to the end of the test has no numbers
    expect(effortWords('claude-haiku-5-5', 'max')).toMatch(/^Far too slow[^\d]+\.$/);
    for (const [m, e] of measured) expect(effortWords(m, e), `${m} ${e}`).toMatch(/^He starts to answer after about \d+ seconds, and an answer costs (about \d+ cents|less than a cent)\. [A-Z].+\.$/);
  });
  it('only the level the server begins with is called the best balance', () => {
    for (const m of CHAT_MODELS) expect(EFFORTS.filter((e) => /best balance/.test(effortWords(m, e)))).toEqual([bestEffort(m)]);
  });
  it('more thinking is never quicker or cheaper', () => {
    for (const m of CHAT_MODELS) {
      const n = measured.filter(([x]) => x === m).map(([, e]) => /after about (\d+).*?(?:about (\d+) cents|less than)/.exec(effortWords(m, e))!.slice(1).map((x) => Number(x ?? 0)));
      for (const k of [0, 1]) expect(n.map((x) => x[k]), m).toEqual(n.map((x) => x[k]).sort((a, b) => a - b));
    }
  });
  it('a model that was not measured gets no made-up numbers', () => {
    expect(effortWords('claude-sonnet-6-1', 'high')).not.toMatch(/\d/);
  });
});
