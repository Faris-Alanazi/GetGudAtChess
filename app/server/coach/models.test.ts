import { describe, expect, it } from 'vitest';
import { CHAT_MODELS, TALK_MODEL, WRAP_UP_MODEL, currentModel, olderModel } from './models';
import { PRICES, costOf, costOfReply } from './prices';

describe('the models he can choose', () => {
  it('offers the newest ones only, Sonnet first', () => {
    expect(CHAT_MODELS).toEqual(['claude-sonnet-5-6', 'claude-opus-5-6', 'claude-haiku-5-5']);
    expect(TALK_MODEL).toBe(CHAT_MODELS[0]);
    expect(WRAP_UP_MODEL).toBe('claude-haiku-5-5');
  });

  it('turns an older saved choice into the newest of its family, and nonsense into the standard', () => {
    expect(currentModel('claude-sonnet-5-5')).toBe('claude-sonnet-5-6');
    expect(currentModel('claude-opus-5-5')).toBe('claude-opus-5-6');
    expect(currentModel('claude-opus-5')).toBe('claude-opus-5-6');
    expect(currentModel('claude-haiku-4-5-20251001')).toBe('claude-haiku-5-5');
    for (const m of CHAT_MODELS) expect(currentModel(m)).toBe(m);
    for (const bad of [undefined, null, 7, '', 'gpt', 'claude-nobody-9']) expect(currentModel(bad)).toBe(TALK_MODEL);
  });

  it('knows which older one to try when an account may not use a new one', () => {
    expect(olderModel('claude-sonnet-5-6')).toBe('claude-sonnet-5-5');
    expect(olderModel('claude-opus-5-6')).toBe('claude-opus-5-5');
    expect(olderModel('claude-haiku-5-5')).toBeUndefined();
    expect(olderModel('claude-sonnet-5-5')).toBeUndefined();
  });

  it('has a price for each of them, and for the older ones that may stand in', () => {
    for (const m of CHAT_MODELS) {
      expect(PRICES[m], m).toBeTruthy();
      const older = olderModel(m);
      if (older) expect(PRICES[older], older).toBeTruthy();
    }
  });
});

describe('what a reply costs', () => {
  const u = (input_tokens: number, output_tokens: number, cache_read_input_tokens = 0, cache_creation_input_tokens = 0) =>
    ({ input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens });

  it('counts what is read, kept, read again and written', () => {
    expect(costOf('claude-sonnet-5-6', u(1_000_000, 0))).toBeCloseTo(2);
    expect(costOf('claude-sonnet-5-6', u(0, 1_000_000))).toBeCloseTo(10);
    expect(costOf('claude-sonnet-5-6', u(0, 0, 1_000_000))).toBeCloseTo(0.1);
    expect(costOf('claude-sonnet-5-6', u(0, 0, 0, 1_000_000))).toBeCloseTo(2.5);
    expect(costOf('claude-opus-5-6', u(1_000_000, 1_000_000, 1_000_000))).toBeCloseTo(24.2);
  });

  it('takes the dearer price of Haiku for a long talk, by everything it reads', () => {
    expect(costOf('claude-haiku-5-5', u(100_000, 1000))).toBeCloseTo(0.0105);
    // 1 token more, and most of it from the cache: the whole call is dearer
    expect(costOf('claude-haiku-5-5', u(1, 1000, 100_000))).toBeCloseTo((0.5 * 1 + 0.05 * 100_000 + 2.5 * 1000) / 1_000_000);
  });

  it('charges a model it does not know the dearest price, so the daily limit stays safe', () => {
    expect(costOf('claude-tomorrow-7', u(1_000_000, 0))).toBeCloseTo(10);
    expect(costOf('claude-sonnet-5-6-20261201', u(1_000_000, 0))).toBeCloseTo(2);
  });

  it('counts every attempt when another model took over', () => {
    const usage = {
      ...u(1000, 100),
      iterations: [
        { type: 'message', model: 'claude-opus-5-6', ...u(1000, 50) },
        { type: 'fallback_message', model: 'claude-opus-5-5', ...u(1000, 100) },
      ],
    };
    expect(costOfReply('claude-opus-5-6', { model: 'claude-opus-5-5', usage })).toBeCloseTo(costOf('claude-opus-5-6', u(1000, 50)) + costOf('claude-opus-5-5', u(1000, 100)));
    expect(costOfReply('claude-opus-5-6', { model: 'claude-opus-5-6', usage: { ...u(1000, 100), iterations: null } })).toBeCloseTo(costOf('claude-opus-5-6', u(1000, 100)));
  });
});
