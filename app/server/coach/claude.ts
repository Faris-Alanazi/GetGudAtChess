// Talking to Claude: the client, one call, and what every request needs.
// The 5.6 models always think (`effort` says how much), refuse a forced tool, and refuse a talk whose earlier part was
// changed. So a talk is only ever added to, and thinking that no longer fits what stands before it (an old talk, a handbook
// that has changed since) is left out instead of breaking the talk.
import Anthropic from '@anthropic-ai/sdk';
import type { Effort } from '../../src/coach/protocol';
import { getKey } from './env';
import { ROOM, bestEffort, olderModel } from './models';

export type Params = Anthropic.Beta.Messages.MessageCreateParamsStreaming;
export type Reply = Anthropic.Beta.BetaMessage;
export type Sent = Anthropic.Beta.BetaMessageParam;
export type Part = Anthropic.Beta.BetaContentBlockParam;
export type SystemPart = Anthropic.Beta.BetaTextBlockParam;
export type ToolDef = Anthropic.Beta.BetaTool;

/** One streamed model call. `onText` gets the words as they come; `onBlockEnd` fires when a piece of text is complete. */
export type StreamFn = (params: Params, onText: (delta: string) => void, onBlockEnd: () => void) => Promise<Reply>;

let client: Anthropic | null = null;
let clientKey = '';

function anthropic(): Anthropic {
  const key = getKey('ANTHROPIC_API_KEY');
  if (!key) throw new Error('The coach needs your Claude key. Add it in Settings, under Keys.');
  if (!client || clientKey !== key) {
    client = new Anthropic({ apiKey: key, maxRetries: 2 });
    clientKey = key;
  }
  return client;
}

export const realStream: StreamFn = async (params, onText, onBlockEnd) => {
  const stream = anthropic().beta.messages.stream(params);
  stream.on('text', (delta) => onText(delta));
  stream.on('contentBlock', (b) => {
    if (b.type === 'text') onBlockEnd();
  });
  return stream.finalMessage();
};

// ---------- the request ----------

export interface Ask {
  system: string | SystemPart[];
  messages: Sent[];
  tools?: ToolDef[];
  /** At most one tool call in a reply. */
  oneTool?: boolean;
  /** Room for thinking, tool calls and words together. */
  maxTokens: number;
  effort: Effort;
  /** The reply is data of this shape. */
  schema?: Record<string, unknown>;
  /** A talk that goes on: what was said so far stays in the cache for the next message. */
  grows?: boolean;
}

/** When Sonnet or Opus declines, another model may answer (the service picks it). Haiku has no such stand-in. */
const STAND_IN = 'server-side-fallback-2026-07-01';
const LET_GO = 'thinking-binding-controls-2026-08-01';
/** The mark where another model took over stays in a talk, and is only read with the stand-in's own header. */
const stoodIn = (messages: Sent[]): boolean => messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'fallback'));

export function requestFor(model: string, a: Ask): Params {
  const haiku = model.startsWith('claude-haiku');
  return {
    model,
    max_tokens: a.maxTokens,
    system: a.system,
    ...(a.tools?.length ? { tools: a.tools } : {}),
    ...(a.tools?.length && a.oneTool ? { tool_choice: { type: 'auto', disable_parallel_tool_use: true } } : {}),
    messages: a.messages,
    ...(a.grows ? { cache_control: { type: 'ephemeral' } } : {}),
    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
    output_config: { effort: a.effort, ...(a.schema ? { format: { type: 'json_schema', schema: a.schema } } : {}) },
    betas: haiku && !stoodIn(a.messages) ? [LET_GO] : [STAND_IN, LET_GO],
    ...(haiku ? {} : { fallbacks: 'default' }),
    stream: true,
  };
}

/** Who answers in a talk: the model he chose, or its older version when his account may not use it, and how long it thinks. */
export interface Speaker {
  model: string;
  modelInstead?: { asked: string; used: string };
  effort?: Effort;
}

/** For an answer in a talk: he thinks as long as was chosen in Settings, and has the room for it. */
export function thinks({ model, effort = bestEffort(model) }: Speaker): Pick<Ask, 'effort' | 'maxTokens'> {
  return { effort, maxTokens: ROOM[effort] };
}

/** Before every message: his choice in Settings, unless this talk has found out that he may not use it. */
export function chooseModel(who: Speaker, wanted: string): void {
  who.model = who.modelInstead?.asked === wanted ? who.modelInstead.used : wanted;
}

/**
 * Turned away before it began. A model his account may not use looks like this: 404, 403, or 400 (Opus 5.6 needs an account
 * that keeps its data for 30 days). A mistake in the request looks the same, but then the older model is turned away too.
 */
const turnedAway = (e: unknown): boolean => e instanceof Anthropic.APIError && [400, 403, 404].includes(e.status ?? 0);

/** One call. When the model is turned away, its older version is tried once, and the talk goes on with that one. */
export async function askClaude(stream: StreamFn, who: Speaker, a: Ask, onText: (delta: string) => void = () => {}, onBlockEnd: () => void = () => {}): Promise<Reply> {
  const asked = who.model;
  try {
    return await stream(requestFor(asked, a), onText, onBlockEnd);
  } catch (first) {
    const used = olderModel(asked);
    if (!used || !turnedAway(first)) throw first;
    let reply: Reply;
    try {
      reply = await stream(requestFor(used, a), onText, onBlockEnd);
    } catch (second) {
      throw turnedAway(second) ? first : second;
    }
    who.model = used;
    who.modelInstead = { asked, used };
    console.info(`[coach] ${asked} was turned away (${(first as InstanceType<typeof Anthropic.APIError>).status}); this talk goes on with ${used}.`);
    return reply;
  }
}

// ---------- the reply ----------

/** The reply does not keep to its form: nothing of it may be kept, shown or run. Asked again, it can work. */
export const brokenReply = (r: Reply): boolean => (r.stop_reason as string | null) === 'schema_enforcement_failed';

/**
 * What of a reply goes into the talk: all of it, unchanged, but for what may not be sent again. That is a piece of text with
 * nothing in it, and, when another model took over in the middle, the first one's thinking and tool calls (the mark between
 * the two keeps its place). Null: it said and did nothing.
 */
export function keepOf(r: Reply): Part[] | null {
  const over = r.content.map((b) => b.type).lastIndexOf('fallback');
  const kept = r.content.filter((b, i) => (b.type === 'text' ? b.text.trim() : i >= over || b.type === 'fallback'));
  return kept.some((b) => b.type === 'text' || b.type === 'tool_use') ? (kept as Part[]) : null;
}

export const textOf = (r: Reply): string => r.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();

export function plainApiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Your Claude key was not accepted. Check it in Settings, under Keys.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the coach. Check the internet connection.';
  if (e instanceof Anthropic.APIError) {
    if (e.status === 402) return 'Your Claude account has no credit left. You can add some at platform.claude.com.';
    if (e.status === 429 || (e.status ?? 0) >= 500) return 'The coach is busy right now. Try again in a minute.';
    return `The coach service returned an error (${e.status ?? 'unknown'}).`;
  }
  // the library itself: an answer that ended in the middle
  if (e instanceof Anthropic.AnthropicError) return 'The answer broke off on the way. Please ask again.';
  return e instanceof Error ? e.message : String(e);
}
