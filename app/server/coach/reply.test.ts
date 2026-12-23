// What happens to a talk when a reply is declined, broken or empty, or the line breaks: he always hears something, and the talk
// never keeps what would break the next message. Made-up replies only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import type { CoachEvent } from '../../src/coach/protocol';
import { runChatTurn, type ChatRequest } from './chat';
import { COL, coachSettings, save, setDataDir } from './data';
import { setAppRoot } from './env';
import { ROOM, bestEffort } from './models';
import type { CoachEngine } from './nodeEngine';
import { DECLINED_LINE, LOST_LINE } from './reply';
import { scripted, type Scripted } from './scripted';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const engine: CoachEngine = { analyse: async () => [], close: () => {} };
const appRoot = fileURLToPath(new URL('../..', import.meta.url));
let dir = '';
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-reply-test-'));
  setAppRoot(appRoot);
  setDataDir(dir);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

async function turn(sessionId: string, message: string, stream: Scripted, more: Partial<ChatRequest> = {}) {
  const events: CoachEvent[] = [];
  const s = await runChatTurn(
    { sessionId, message, mode: 'position', board: { fen: START, ply: 0, inSideLine: false }, ...more },
    (e) => events.push(e), { stream, engine, skipCap: true },
  );
  return { s, events, said: events.flatMap((e) => (e.type === 'sentence' ? [e.text] : [])), kinds: events.map((e) => e.type) };
}
const textsOf = (m: unknown) => JSON.stringify(m);

describe('a reply the model declines', () => {
  it('is answered with a plain line, and is taken out of the talk so that the next one is not declined too', async () => {
    const stream = scripted([{ text: ['Both sides are equal.'] }, { content: [], stop: 'refusal' }, { text: ['White moves first.'] }]);
    await turn('declined-1', 'Who is better?', stream);
    const bad = await turn('declined-1', 'something odd', stream);
    expect(bad.said).toEqual([DECLINED_LINE]);
    expect(bad.kinds).toEqual(['incident', 'sentence', 'usage', 'done']);
    expect(bad.s.messages).toHaveLength(2);
    // what was said still stands in the talk he can read
    expect(bad.s.transcript.map((t) => t.text)).toEqual(['Who is better?', 'Both sides are equal.', 'something odd', DECLINED_LINE]);
    const next = await turn('declined-1', 'Who moves first?', stream);
    expect(next.said).toEqual(['White moves first.']);
    expect(textsOf(stream.seen[2].messages)).not.toContain('something odd');
  });

  it('declined in the very first message: the next one begins the talk again, with the facts the first one had', async () => {
    const stream = scripted([{ content: [], stop: 'refusal' }, { text: ['Fine.'] }]);
    await turn('declined-2', 'x', stream);
    await turn('declined-2', 'Who is better?', stream);
    expect(textsOf(stream.seen[1].messages[0])).toContain('[Position]');
    expect(stream.seen[1].messages).toHaveLength(1);
  });
});

describe('a reply that is broken or empty', () => {
  it('broken: nothing of it is kept or run, and it is asked once more', async () => {
    const stream = scripted([{ tools: [{ name: 'clear_drawings', input: {} }], stop: 'schema_enforcement_failed' }, { text: ['Equal.'] }]);
    const r = await turn('broken-1', 'Who is better?', stream);
    expect(stream.calls).toBe(2);
    expect(r.kinds).toEqual(['sentence', 'usage', 'done']);
    expect(r.s.messages).toHaveLength(2);
  });

  it('empty after a tool: it is asked to speak, and nothing empty is kept', async () => {
    const stream = scripted([{ tools: [{ name: 'list_threats', input: {} }] }, { content: [] }, { text: ['Nothing is in danger.'] }]);
    const r = await turn('empty-1', 'What are the threats?', stream);
    expect(r.said).toEqual(['Nothing is in danger.']);
    expect(r.s.messages.every((m) => !!m.content?.length)).toBe(true);
    expect(textsOf(stream.seen[2].messages.at(-1))).toContain('Answer the player now');
  });

  it('empty again and again: he hears a plain line, not nothing', async () => {
    const stream = scripted([{ content: [{ type: 'thinking', thinking: '', signature: 's' }] }]);
    const r = await turn('empty-2', 'Hello?', stream);
    expect(stream.calls).toBe(2);
    expect(r.said).toEqual([LOST_LINE]);
  });

  it('it only asked its question on the board: that is an answer', async () => {
    const good: CoachEngine = { analyse: async () => [{ uci: 'e2e4', san: 'e4', win: 55, pv: ['e2e4'], depth: 20 }], close: () => {} };
    const stream = scripted([{ tools: [{ name: 'ask_question', input: { kind: 'best_move', question: 'What do you play?' } }] }, { content: [] }]);
    const events: CoachEvent[] = [];
    await runChatTurn({ sessionId: 'empty-3', message: 'Test me', mode: 'review', board: { fen: START, ply: 0, inSideLine: false } }, (e) => events.push(e), { stream, engine: good, skipCap: true });
    expect(events.map((e) => e.type)).toEqual(['action', 'usage', 'done']);
    expect(stream.calls).toBe(2);
  });
});

describe('a sentence that is stopped', () => {
  it('the coach goes on from what he has heard, and says none of it twice', async () => {
    const stream = scripted([{ text: ['Both sides still have all their pieces.', ' The queen takes on h7 and wins.'] }, { text: ['Both sides have all their pieces.', ' White moves first.'] }]);
    const r = await turn('stopped-1', 'What do you see?', stream);
    expect(r.said).toEqual(['Both sides still have all their pieces.', 'White moves first.']);
    expect(textsOf(stream.seen[1].messages.at(-1))).toMatch(/The player has heard: .*Both sides still have all their pieces.*Go on from there/);
  });
});

describe('when the line breaks', () => {
  it('tells it in plain words, and the same words sent again stand in the talk once', async () => {
    const stream = scripted([{ fail: new Anthropic.APIConnectionError({ message: 'offline' }) }, { text: ['Equal.'] }]);
    const bad = await turn('offline-1', 'Who is better?', stream);
    expect(bad.kinds).toEqual(['error', 'usage', 'done']);
    const again = await turn('offline-1', 'Who is better?', stream);
    expect(again.said).toEqual(['Equal.']);
    expect(again.s.transcript.map((t) => t.text)).toEqual(['Who is better?', 'Equal.']);
  });
});

describe('what was said on the page before his message', () => {
  it('goes to the model before his words, and into the talk with the right speakers', async () => {
    const stream = scripted([{ text: ['Equal.'] }]);
    const r = await turn('said-1', 'And now?', stream, { said: [{ who: 'you', text: 'Why do I lose?' }, { who: 'coach', text: 'One move at a time.' }] });
    const sent = textsOf(stream.seen[0].messages[0]);
    expect(sent.indexOf('Player: Why do I lose?')).toBeGreaterThan(0);
    expect(sent.indexOf('And now?')).toBeGreaterThan(sent.indexOf('You (the coach): One move at a time.'));
    expect(r.s.transcript.map((t) => [t.role, t.text])).toEqual([['owner', 'Why do I lose?'], ['coach', 'One move at a time.'], ['owner', 'And now?'], ['coach', 'Equal.']]);
    expect(new Set(r.s.transcript.map((t) => t.id)).size).toBe(4);
  });
});

describe('which model answers', () => {
  it('his saved older choice is the newest one of its family', async () => {
    await save(COL.settings, { id: 'coach', chatModel: 'claude-opus-5-5', summaryModel: 'x', wrapUpModel: 'y', dailyCapUsd: 3, speak: false });
    expect(await coachSettings()).toEqual({ id: 'coach', chatModel: 'claude-opus-5-6', effort: bestEffort('claude-opus-5-6'), dailyCapUsd: 3 });
    const stream = scripted([{ text: ['Equal.'] }]);
    await turn('model-1', 'Who is better?', stream);
    expect(stream.seen[0].model).toBe('claude-opus-5-6');
  });

  it('he thinks as long as Settings say, with room for it, also in a talk that has begun already', async () => {
    const stream = scripted([{ text: ['Equal.'] }, { text: ['Still equal.'] }]);
    await turn('effort-1', 'Who is better?', stream);
    await save(COL.settings, { id: 'coach', chatModel: 'claude-opus-5-6', effort: 'max', dailyCapUsd: 3 });
    await turn('effort-1', 'And now?', stream);
    await save(COL.settings, { id: 'coach', chatModel: 'claude-opus-5-6', dailyCapUsd: 3 });
    expect(stream.seen.map((p) => [p.output_config?.effort, p.max_tokens])).toEqual([['low', ROOM.low], ['max', ROOM.max]]);
  });

  it('a talk that found out he may not use it goes on with the older one', async () => {
    const no = Anthropic.APIError.generate(404, { type: 'error', error: { type: 'not_found_error', message: 'model' } }, undefined, new Headers());
    const stream = scripted([{ fail: no }, { text: ['Equal.'] }, { text: ['Still equal.'] }]);
    await turn('model-2', 'Who is better?', stream);
    await turn('model-2', 'And now?', stream);
    expect(stream.seen.map((p) => p.model)).toEqual(['claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5-5']);
  });
});
