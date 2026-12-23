import { describe, expect, it } from 'vitest';
import { CHAT_MODELS } from '../../server/coach/models';
import { modelWords } from './models';

describe('the names of the models in Settings', () => {
  it('every model the server offers has a sentence of its own, and only one says it is the right one', () => {
    const words = CHAT_MODELS.map(modelWords);
    for (const w of words) expect(w).toMatch(/^(Sonnet|Opus|Haiku) \d\.\d: /);
    expect(new Set(words).size).toBe(CHAT_MODELS.length);
    expect(words.filter((w) => /the right one/.test(w))).toHaveLength(1);
    expect(modelWords(CHAT_MODELS[0])).toMatch(/the right one/);
  });
  it('a newer one goes by its own name', () => {
    expect(modelWords('claude-sonnet-6-1')).toBe('Sonnet 6.1');
    expect(modelWords('claude-opus-7')).toBe('Opus 7');
    expect(modelWords('something-else')).toBe('something-else');
  });
});
