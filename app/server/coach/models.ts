// Which Claude models the coach may use, and how long they may think: the lists he chooses from in Settings, a saved older
// choice brought up to date, and the older model that stands in when his account may not use the newest one.
import type { Effort } from '../../src/coach/protocol';

/** The standard for talking. In the test of 23 December 2026 (27 questions, marked blind, twice) it was the best teacher at every
 *  level, and the first to answer. */
export const TALK_MODEL = 'claude-opus-5-6';
/** The summary at the end of a talk is a small job: always the small model. */
export const WRAP_UP_MODEL = 'claude-haiku-5-5';

/** What he can choose from, the standard first. */
export const CHAT_MODELS = [TALK_MODEL, 'claude-sonnet-5-6', 'claude-haiku-5-5'];

const NEWEST: Record<string, string> = { sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6', haiku: 'claude-haiku-5-5' };

/** His saved choice today: an older version becomes the newest one of its family, which costs the same or less. */
export function currentModel(saved: unknown): string {
  if (typeof saved !== 'string') return TALK_MODEL;
  if (CHAT_MODELS.includes(saved)) return saved;
  return NEWEST[/^claude-([a-z]+)/.exec(saved)?.[1] ?? ''] ?? TALK_MODEL;
}

/** What he can choose from, the quickest first. Every model above knows all five. */
export const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
/** Where each of them is best: above it the same test found his answers later and dearer, and hardly better. The engine has worked
 *  out the chess already; he only has to explain it. */
const BEST: Record<string, Effort> = { 'claude-opus-5-6': 'low', 'claude-sonnet-5-6': 'medium', 'claude-haiku-5-5': 'high' };
export const bestEffort = (model: string): Effort => BEST[model] ?? 'medium';
/** What he chose for this model, or else what is best for it. */
export const currentEffort = (saved: unknown, model: string): Effort => EFFORTS.find((e) => e === saved) ?? bestEffort(model);
/** Room for thinking, tool calls and words together. Who thinks longer needs more of it, or he stops before he has said a word. */
export const ROOM: Record<Effort, number> = { low: 12_000, medium: 12_000, high: 32_000, xhigh: 64_000, max: 64_000 };

const OLDER: Record<string, string> = { 'claude-sonnet-5-6': 'claude-sonnet-5-5', 'claude-opus-5-6': 'claude-opus-5-5' };

/** The model to try once when his account may not use this one. */
export const olderModel = (model: string): string | undefined => OLDER[model];
