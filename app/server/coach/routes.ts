// The coach's and the voice's HTTP routes. Loaded by the coach() plugin (plugin.ts) through Vite.
// Keys stay here on the server; the browser only ever sees text, events and audio.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CoachEvent, CoachStatus, SessionRow } from '../../src/coach/protocol';
import { modeOf, requestOf, runChatTurn } from './chat';
import { plainApiError, realStream } from './claude';
import { CapError, COL, coachSettings, save, spentToday, type CoachSettings } from './data';
import { forgetKeys, hasKey, keysFile, setAppRoot } from './env';
import { handleKeySave } from './keys';
import { getEngine } from './nodeEngine';
import { PLAY_CHECK_NODES, PlayInputError, lastMoveFacts, parsePlay, playCheckOf, prepareLook } from './play';
import { CHAT_MODELS } from './models';
import { PRICES_CHECKED_ON } from './prices';
import { inTurn } from './queue';
import { SESSION_ID_RE, listIncidents, listSessions, loadSession } from './session';
import { endSession } from './summaries';
import { coachKnows, sessionMessages } from './knows';
import { VoiceError, forgetVoices, listVoices, speak, transcribe } from './voice';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function readRaw(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'The request is too large.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = (await readRaw(req, 512 * 1024)).toString('utf8');
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'The body is not valid JSON.');
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Only the app's own pages may call these routes (they spend money). */
function checkOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) throw new HttpError(403, 'Not allowed.');
  if (req.method === 'POST' && req.headers['x-coach-client'] !== '1') throw new HttpError(403, 'Not allowed.');
}

/** The engine's facts about a move on the Play page. No model and no cost: every game with the coach asks for them after each move. */
const PLAY_FACTS = '/api/play/facts';
/** It is his turn there: the engine looks at the position while he thinks, so the check after his move is quicker. */
const PLAY_PREPARE = '/api/play/prepare';

async function status(): Promise<CoachStatus> {
  const [s, spent] = await Promise.all([coachSettings(), spentToday()]);
  return {
    anthropicKey: hasKey('ANTHROPIC_API_KEY'),
    elevenLabsKey: hasKey('ELEVENLABS_API_KEY'),
    // one model does the talking and the explaining; the summary at the end is always the small one's (models.ts)
    models: { chat: s.chatModel },
    modelChoices: { chat: CHAT_MODELS },
    voiceId: s.voiceId,
    voiceName: s.voiceName,
    dailyCapUsd: s.dailyCapUsd,
    spentTodayUsd: spent,
    pricesCheckedOn: PRICES_CHECKED_ON,
  };
}

async function saveSettings(body: Record<string, unknown>) {
  const cur = await coachSettings();
  const next: CoachSettings = { ...cur };
  if (typeof body.chatModel === 'string' && CHAT_MODELS.includes(body.chatModel)) next.chatModel = body.chatModel;
  if (typeof body.voiceId === 'string' && /^[A-Za-z0-9]{8,40}$/.test(body.voiceId)) next.voiceId = body.voiceId;
  if (typeof body.voiceName === 'string') next.voiceName = body.voiceName.slice(0, 60);
  if (typeof body.dailyCapUsd === 'number' && body.dailyCapUsd >= 0.1 && body.dailyCapUsd <= 50) next.dailyCapUsd = Math.round(body.dailyCapUsd * 100) / 100;
  await save(COL.settings, next);
  return status();
}

async function chat(req: IncomingMessage, res: ServerResponse, appRoot: string) {
  const body = await readJson(req);
  const sessionId = String(body.sessionId ?? '');
  if (!SESSION_ID_RE.test(sessionId)) throw new HttpError(400, 'Bad session id.');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  const emit = (e: CoachEvent) => {
    if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(e)}\n\n`);
  };
  try {
    // two messages at once: the second one waits for the answer to the first. When its page has gone meanwhile (he pressed a
    // button instead), nobody would hear the answer, and it is not asked for.
    await inTurn(sessionId, async () => (res.destroyed ? undefined
      : runChatTurn(requestOf(sessionId, body), emit, { stream: realStream, engine: getEngine(appRoot) })));
  } catch (e) {
    emit({ type: 'error', message: plainApiError(e) });
    emit({ type: 'done' });
  } finally {
    res.end();
  }
}

async function handle(req: IncomingMessage, res: ServerResponse, appRoot: string): Promise<boolean> {
  setAppRoot(appRoot);
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  const method = req.method ?? 'GET';
  if (!p.startsWith('/api/coach/') && !p.startsWith('/api/voice/') && p !== PLAY_FACTS && p !== PLAY_PREPARE) return false;
  checkOrigin(req);

  if (p === '/api/coach/status' && method === 'GET') return send(res, 200, await status()), true;
  // a new key from Settings: written where the keys are read; the answer says only whether each is set
  if (p === '/api/coach/key') return await handleKeySave(req, res, keysFile(), () => { forgetKeys(); forgetVoices(); }), true;
  if (p === '/api/coach/settings' && method === 'POST') return send(res, 200, await saveSettings(await readJson(req))), true;
  if (p === '/api/coach/incidents' && method === 'GET') return send(res, 200, await listIncidents()), true;
  if (p === '/api/coach/sessions' && method === 'GET') return send(res, 200, await sessionRows()), true;
  if ((p === PLAY_FACTS || p === PLAY_PREPARE) && method === 'POST') {
    const body = await readJson(req);
    const nodes = PLAY_CHECK_NODES[playCheckOf(body.check)];
    try {
      if (p === PLAY_PREPARE) {
        prepareLook(getEngine(appRoot), body.fen, nodes);
        return send(res, 200, { ok: true }), true;
      }
      return send(res, 200, await lastMoveFacts(getEngine(appRoot), parsePlay(body.play), nodes)), true;
    } catch (e) {
      if (e instanceof PlayInputError) throw new HttpError(400, e.message);
      throw e;
    }
  }
  if (p === '/api/coach/knows' && method === 'GET') {
    return send(res, 200, await coachKnows(modeOf(url.searchParams.get('mode')))), true;
  }
  if (p.startsWith('/api/coach/session/') && p.endsWith('/messages') && method === 'GET') {
    const id = decodeURIComponent(p.slice('/api/coach/session/'.length, -'/messages'.length));
    if (!SESSION_ID_RE.test(id)) throw new HttpError(400, 'Bad session id.');
    const r = await sessionMessages(id);
    return r ? send(res, 200, r) : send(res, 404, { error: 'No such session.' }), true;
  }
  if (p.startsWith('/api/coach/session/') && method === 'GET') {
    const id = decodeURIComponent(p.slice('/api/coach/session/'.length));
    if (!SESSION_ID_RE.test(id)) throw new HttpError(400, 'Bad session id.');
    const s = await loadSession(id);
    if (!s) return send(res, 404, { error: 'No such session.' }), true;
    return send(res, 200, { id: s.id, mode: s.mode ?? 'review', gameId: s.gameId, transcript: s.transcript, costUsd: s.costUsd, incidents: s.incidents, lastContextTokens: s.lastContextTokens, ended: !!s.ended, summary: s.summary }), true;
  }
  if (p === '/api/coach/chat' && method === 'POST') return await chat(req, res, appRoot), true;
  if (p === '/api/coach/end' && method === 'POST') {
    const body = await readJson(req);
    const id = String(body.sessionId ?? '');
    if (!SESSION_ID_RE.test(id)) throw new HttpError(400, 'Bad session id.');
    // the last answer of the talk is written first
    return send(res, 200, await inTurn(id, () => endSession(id))), true;
  }

  if (p === '/api/voice/voices' && method === 'GET') return send(res, 200, await listVoices((await coachSettings()).voiceId)), true;
  if (p === '/api/voice/tts' && method === 'POST') {
    const body = await readJson(req);
    const s = await coachSettings();
    const voiceId = typeof body.voiceId === 'string' && body.voiceId ? body.voiceId : s.voiceId;
    if (!voiceId) throw new HttpError(400, 'Pick a voice in Settings first.');
    const audio = await speak(String(body.text ?? ''), voiceId);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    const reader = audio.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
    return true;
  }
  if (p === '/api/voice/stt' && method === 'POST') {
    const audio = await readRaw(req, 15 * 1024 * 1024);
    const text = await transcribe(audio, String(req.headers['content-type'] ?? 'audio/webm'));
    return send(res, 200, { text }), true;
  }
  send(res, 404, { error: 'Not found' });
  return true;
}

async function sessionRows(): Promise<SessionRow[]> {
  const all = await listSessions();
  return all.map((s) => ({
    id: s.id, mode: s.mode ?? 'review', gameId: s.gameId, createdAt: s.createdAt, updatedAt: s.updatedAt,
    costUsd: s.costUsd, incidents: s.incidents, lines: s.transcript.length,
    firstLine: s.transcript.find((t) => t.role === 'coach')?.text, summary: s.summary, ended: !!s.ended,
  }));
}

/** Answers /api/coach/* and /api/voice/*; returns false for anything else. */
export async function handleCoach(req: IncomingMessage, res: ServerResponse, appRoot: string): Promise<boolean> {
  try {
    return await handle(req, res, appRoot);
  } catch (e) {
    const status = e instanceof HttpError || e instanceof VoiceError ? e.status : e instanceof CapError ? 429 : 500;
    const message = e instanceof HttpError || e instanceof VoiceError || e instanceof CapError ? e.message : plainApiError(e);
    if (res.headersSent) res.end();
    else send(res, status, { error: message });
    return true;
  }
}
