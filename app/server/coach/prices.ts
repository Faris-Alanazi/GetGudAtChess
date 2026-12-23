// Claude prices in US dollars per million tokens.
// Checked on 2026-12-23 against Anthropic's published prices (platform.claude.com, "Pricing").
// Keeping something in the cache for 5 minutes costs 1.25x the input price; reading it again: the listed price.
import type Anthropic from '@anthropic-ai/sdk';

export const PRICES_CHECKED_ON = '2026-12-23';

interface Price { input: number; output: number; cacheRead: number }

export const PRICES: Record<string, Price & { /** When it reads more than `over` tokens at once, the whole call costs this. */ long?: Price & { over: number } }> = {
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, long: { over: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05 } },
  // these may stand in: when his account may not use a new one, or when a new one declines to answer
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5 },
};

/** Unknown models are charged at the most expensive known rate, so the daily limit stays safe. */
const FALLBACK_PRICE: Price = { input: 10, output: 50, cacheRead: 1 };

/** `reads`: how many tokens the call reads in all. */
export function priceOf(model: string, reads = 0): Price {
  const p = PRICES[model] ?? PRICES[model.replace(/-\d{8}$/, '')];
  if (!p) return FALLBACK_PRICE;
  return p.long && reads > p.long.over ? p.long : p;
}

type UsageLike = Pick<Anthropic.Usage, 'input_tokens' | 'output_tokens'> & {
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function costOf(model: string, u: UsageLike): number {
  const p = priceOf(model, contextTokens(u));
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  return (u.input_tokens * p.input + write * p.input * 1.25 + read * p.cacheRead + u.output_tokens * p.output) / 1_000_000;
}

/** One attempt inside a reply, when another model took over after the first one declined. */
interface Attempt extends UsageLike { type: string; model?: string | null }

/** What a whole reply cost. `asked`: the model that was asked. When another one took over, every attempt is paid. */
export function costOfReply(asked: string, reply: { model?: string; usage: UsageLike & { iterations?: unknown } }): number {
  const attempts = (Array.isArray(reply.usage.iterations) ? reply.usage.iterations : []) as Attempt[];
  if (attempts.some((a) => a.type === 'fallback_message')) return attempts.reduce((sum, a) => sum + costOf(a.model ?? asked, a), 0);
  return costOf(reply.model || asked, reply.usage);
}

/** Everything the model read on this request: how full its memory is. */
export function contextTokens(u: UsageLike): number {
  return u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
}

export const CONTEXT_WINDOW = 1_000_000;
