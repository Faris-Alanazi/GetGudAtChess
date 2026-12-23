// The summary that closes a talk, with up to three notes about habits. Always by the small model.
import { notationToWords } from '../../src/coach/protocol';
import { checkSentence, findMentions, normSan, takeSentences } from './check';
import { askClaude, brokenReply, realStream, textOf, type Ask, type StreamFn } from './claude';
import { addSpend, checkCap } from './data';
import { gameBits } from './game';
import { WRAP_UP_MODEL } from './models';
import { saveNote } from './notes';
import { costOfReply } from './prices';
import { checkContext } from './reader';
import { loadSession, recordIncident, saveSession } from './session';

const NOTE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { game_id: { type: 'string' }, ply: { type: 'integer' }, topic: { type: 'string' }, text: { type: 'string' } },
        required: ['game_id', 'ply', 'topic', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'notes'],
  additionalProperties: false,
};
interface Closing { summary: string; notes: { game_id: string; ply: number; topic: string; text: string }[] }

/** What the small model wrote, or nothing: a talk is closed in any case. */
function closingOf(text: string): Closing {
  try {
    const c = JSON.parse(text) as Partial<Closing>;
    return { summary: typeof c.summary === 'string' ? c.summary : '', notes: Array.isArray(c.notes) ? c.notes : [] };
  } catch {
    return { summary: '', notes: [] };
  }
}

const SPEAKER = { owner: 'Player', app: 'App', coach: 'Coach' };

export async function endSession(sessionId: string, stream: StreamFn = realStream): Promise<{ summary: string; notes: number; costUsd: number }> {
  const s = await loadSession(sessionId);
  if (!s) throw new Error('No such session.');
  if (s.transcript.length === 0) {
    s.ended = true;
    await saveSession(s);
    return { summary: '', notes: 0, costUsd: 0 };
  }
  await checkCap();
  const lines = s.transcript.map((t) => `${SPEAKER[t.role]}${t.ply !== undefined ? ` (ply ${t.ply})` : ''}: ${t.text}`).join('\n');
  const ask: Ask = {
    system: 'You close a chess coaching session. Write a summary in 2 to 4 short plain sentences: what was covered and what to come back to. Then up to 3 coach notes about habits that showed up, each tied to the game id and ply where it showed. Only use what is in the transcript. If nothing is worth a note, give no notes.',
    messages: [{ role: 'user', content: `Game id: ${s.gameId ?? 'none (no saved game, so give no notes)'}\nTranscript:\n${lines.slice(-30_000)}` }],
    maxTokens: 4000,
    effort: 'low',
    schema: NOTE_SCHEMA,
  };
  let costUsd = 0;
  let written: Closing = { summary: '', notes: [] };
  for (let tries = 0; tries < 2; tries++) {
    const msg = await askClaude(stream, { model: WRAP_UP_MODEL }, ask);
    const usd = costOfReply(WRAP_UP_MODEL, msg);
    costUsd += usd;
    await addSpend(usd);
    if (brokenReply(msg)) continue;
    if (msg.stop_reason !== 'refusal') written = closingOf(textOf(msg));
    break;
  }
  s.costUsd += costUsd;

  // read like everything the coach says; a move he named himself may be repeated
  const check = checkContext(s, await gameBits(s.gameId));
  for (const t of s.transcript) if (t.role === 'owner') for (const m of findMentions(t.text)) if (m.kind === 'san') check.allowedSans.add(normSan(m.text));
  const refuse = (attempted: string, reason: string) => recordIncident(s, { kind: 'note_refused', tool: 'session wrap-up', attempted, reason });

  let saved = 0;
  // Notes must point at a saved game: a loose position or a talk about his chess has none.
  for (const n of (s.gameId ? written.notes : []).slice(0, 3)) {
    try {
      const ok = checkSentence(n.text, check);
      if (!ok.ok) throw new Error(ok.reason);
      await saveNote({ gameId: n.game_id, ply: n.ply, topic: n.topic, text: n.text, sessionId: s.id });
      saved++;
    } catch (e) {
      await refuse(JSON.stringify(n), e instanceof Error ? e.message : String(e));
    }
  }
  const summary: string[] = [];
  for (const line of takeSentences(written.summary.trim(), true).sentences) {
    const ok = checkSentence(line, check);
    if (ok.ok) summary.push(line); else await refuse(line, ok.reason);
  }
  s.summary = notationToWords(summary.join(' '));
  s.ended = true;
  await saveSession(s);
  return { summary: s.summary, notes: saved, costUsd };
}
