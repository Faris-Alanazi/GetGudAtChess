// "What the coach knows", for the Settings page: everything the coach is given before it says a word (its
// standing instructions, the player file, its tools), and every message the app sent it in a past conversation.
import type { CoachMode } from '../../src/coach/protocol';
import { coachSettings } from './data';
import { PAGES_FOR, pageText } from './handbook';
import { playerFileText } from './playerFile';
import { CONTEXT_WINDOW, priceOf } from './prices';
import { loadSession } from './session';
import { toolDefsFor } from './toolDefs';

/** About how many tokens (the units the coach reads and is paid by) a text is: about four letters each. */
export const tokensOf = (text: string): number => Math.round(text.length / 4);

export interface CoachKnows {
  mode: CoachMode;
  pages: { name: string; text: string }[];
  playerFile: string;
  tools: { name: string; description: string }[];
  tokens: { pages: number; playerFile: number; tools: number; total: number };
  contextWindow: number;
  model: string;
  /** Dollars for these instructions: the first message of a conversation, then each later one (they are cached). */
  cost: { first: number; later: number };
}

export async function coachKnows(mode: CoachMode): Promise<CoachKnows> {
  const pages = PAGES_FOR[mode].map((name) => ({ name, text: pageText(name) }));
  const playerFile = await playerFileText();
  const tools = toolDefsFor(mode).map((t) => ({ name: t.name, description: t.description ?? '' }));
  const tokens = {
    pages: tokensOf(pages.map((p) => p.text).join('\n\n')),
    playerFile: tokensOf(playerFile),
    tools: tokensOf(JSON.stringify(toolDefsFor(mode))),
    total: 0,
  };
  tokens.total = tokens.pages + tokens.playerFile + tokens.tools;
  const settings = await coachSettings();
  const price = priceOf(settings.chatModel);
  return {
    mode, pages, playerFile, tools, tokens, contextWindow: CONTEXT_WINDOW, model: settings.chatModel,
    cost: { first: (tokens.total * price.input * 1.25) / 1_000_000, later: (tokens.total * price.cacheRead) / 1_000_000 },
  };
}

export interface SentPart { kind: 'text' | 'tool_call' | 'tool_result' | 'thinking'; text: string }
export interface SentMessage { from: 'app' | 'coach'; parts: SentPart[] }

const show = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v, null, 1));

/** Every message of a past conversation, as it was sent: the app's (the player's words, the app's facts, tool results) and the coach's. */
export async function sessionMessages(id: string): Promise<{ id: string; mode: CoachMode; messages: SentMessage[] } | null> {
  const s = await loadSession(id);
  if (!s) return null;
  const messages: SentMessage[] = s.messages.map((m) => {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content as unknown as Record<string, unknown>[]);
    const parts: SentPart[] = [];
    for (const b of blocks) {
      if (b.type === 'text') parts.push({ kind: 'text', text: String(b.text ?? '') });
      else if (b.type === 'tool_use') parts.push({ kind: 'tool_call', text: `${String(b.name)}(${show(b.input)})` });
      else if (b.type === 'tool_result') {
        const c = b.content;
        const text = Array.isArray(c) ? c.map((x: { text?: string }) => x.text ?? show(x)).join('\n') : show(c);
        parts.push({ kind: 'tool_result', text });
      } else if (b.type === 'thinking' || b.type === 'redacted_thinking') parts.push({ kind: 'thinking', text: '(the coach thinking: not kept)' });
      else if (b.type === 'fallback') parts.push({ kind: 'thinking', text: '(another model took over here)' });
    }
    return { from: m.role === 'user' ? 'app' : 'coach', parts };
  });
  return { id: s.id, mode: s.mode ?? 'review', messages };
}
