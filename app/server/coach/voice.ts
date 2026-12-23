// The coach's voice through ElevenLabs (plain fetch, key sent only as the xi-api-key header).
import { LISTEN_RATES } from '../../src/coach/protocol';
import { getKey } from './env';

const BASE = 'https://api.elevenlabs.io';

function key(): string {
  const k = getKey('ELEVENLABS_API_KEY');
  if (!k) throw new VoiceError(400, 'The ElevenLabs key is missing. Add ELEVENLABS_API_KEY to app/.env.local.');
  return k;
}

export class VoiceError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function failure(res: Response, what: string): Promise<VoiceError> {
  let detail = '';
  try {
    const j = (await res.json()) as { detail?: { message?: string; status?: string } | string };
    detail = typeof j.detail === 'string' ? j.detail : j.detail?.message ?? j.detail?.status ?? '';
  } catch {
    /* no body */
  }
  if (res.status === 401 || res.status === 403) {
    return new VoiceError(401, /permission/i.test(detail) ? `Your ElevenLabs key may not do this (${what.toLowerCase()}). Give the key that right at elevenlabs.io, under API keys.` : 'The ElevenLabs key was not accepted.');
  }
  return new VoiceError(res.status >= 500 ? 502 : res.status, `${what} failed (${res.status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}.`);
}

export interface VoiceInfo { id: string; name: string; sampleUrl?: string; description?: string }

/** One voice as ElevenLabs lists it. */
export interface AccountVoice {
  voice_id: string;
  name: string;
  preview_url?: string;
  description?: string;
  labels?: Record<string, string>;
  verified_languages?: { language?: string }[];
}

/**
 * The three English voices the coach offers. They are
 * ElevenLabs' own ready-made voices: George (British, warm), Sarah (American, calm), Brian (American, deep).
 */
export const ENGLISH_VOICES: readonly { id: string; name: string }[] = [
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George' },
  { id: 'EXAVITQu4vr4xnAQ5fGb', name: 'Sarah' },
  { id: 'nPczCjzI2devNBz1zQrb', name: 'Brian' },
];

const ENGLISH_ACCENTS = /\b(american|british|english|australian|irish|scottish|canadian|us|uk)\b/i;

function isEnglish(v: AccountVoice): boolean {
  if (ENGLISH_VOICES.some((e) => e.id === v.voice_id)) return true;
  const lang = v.labels?.language;
  if (lang) return /^en\b/i.test(lang);
  if (v.verified_languages?.length) return v.verified_languages.some((l) => /^en\b/i.test(l.language ?? ''));
  return ENGLISH_ACCENTS.test(v.labels?.accent ?? '');
}

const toInfo = (v: AccountVoice): VoiceInfo => ({
  id: v.voice_id,
  name: v.name,
  sampleUrl: v.preview_url || undefined,
  description: v.description || Object.values(v.labels ?? {}).join(', ') || undefined,
});

/**
 * Exactly three English voices: the chosen one first when it is English, then the fixed three,
 * then other English voices of the account. `account` is null when the list could not be read.
 */
export function threeEnglishVoices(account: AccountVoice[] | null, chosenId?: string): VoiceInfo[] {
  const list = account ?? [];
  const inAccount = new Map(list.map((v) => [v.voice_id, v]));
  const order: VoiceInfo[] = [];
  const add = (x: VoiceInfo) => { if (!order.some((o) => o.id === x.id)) order.push(x); };
  const chosen = chosenId ? inAccount.get(chosenId) : undefined;
  if (chosen && isEnglish(chosen)) add(toInfo(chosen));
  for (const e of ENGLISH_VOICES) { const v = inAccount.get(e.id); if (v) add(toInfo(v)); }
  for (const v of list) if (isEnglish(v)) add(toInfo(v));
  for (const e of ENGLISH_VOICES) add({ id: e.id, name: e.name });
  return order.slice(0, 3);
}

let voicesCache: { at: number; list: AccountVoice[] } | null = null;

/** Forget the cached lists (after a new key is saved). */
export function forgetVoices(): void {
  voicesCache = null;
  ttsModel = null;
}

/** The three voices the coach offers (see threeEnglishVoices). */
export async function listVoices(chosenId?: string): Promise<VoiceInfo[]> {
  if (!voicesCache || Date.now() - voicesCache.at >= 10 * 60_000) {
    const res = await fetch(`${BASE}/v2/voices?page_size=100`, { headers: { 'xi-api-key': key() } });
    if (!res.ok) throw await failure(res, 'Loading the voices');
    const j = (await res.json()) as { voices?: AccountVoice[] };
    voicesCache = { at: Date.now(), list: j.voices ?? [] };
  }
  return threeEnglishVoices(voicesCache.list, chosenId);
}

let ttsModel: string | null = null;

/** The fastest text-to-speech model the account offers (a "flash" model if there is one). */
export async function fastestTtsModel(): Promise<string> {
  if (ttsModel) return ttsModel;
  try {
    const res = await fetch(`${BASE}/v1/models`, { headers: { 'xi-api-key': key() } });
    if (res.ok) {
      const models = (await res.json()) as { model_id: string; can_do_text_to_speech?: boolean }[];
      const tts = models.filter((m) => m.can_do_text_to_speech !== false).map((m) => m.model_id);
      const pick = (word: string) => tts.filter((id) => id.includes(word)).sort().reverse()[0];
      ttsModel = pick('flash') ?? pick('turbo') ?? tts[0] ?? 'eleven_flash_v2_5';
      return ttsModel;
    }
  } catch {
    /* fall through */
  }
  return 'eleven_flash_v2_5';
}

/** Text to speech: returns the audio as a stream (MP3). */
export async function speak(text: string, voiceId: string): Promise<Response> {
  if (!/^[A-Za-z0-9]{8,40}$/.test(voiceId)) throw new VoiceError(400, 'That voice id does not look right.');
  const t = text.trim().slice(0, 600);
  if (!t) throw new VoiceError(400, 'Nothing to say.');
  const model = await fastestTtsModel();
  const call = () => fetch(`${BASE}/v1/text-to-speech/${voiceId}/stream?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': key(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: t, model_id: model }),
  });
  let res: Response;
  try {
    res = await call();
  } catch {
    // a dropped connection: try once more before giving up
    try {
      res = await call();
    } catch {
      throw new VoiceError(502, 'Could not reach the voice service.');
    }
  }
  if (!res.ok || !res.body) throw await failure(res, 'Speaking');
  return res;
}

/** A word that sounds like one of these is written as this one. */
const CHESS_WORDS = ['send', 'knight', 'bishop', 'rook', 'queen', 'king', 'pawn', 'castle', 'checkmate', 'en passant', 'e4', 'd4', 'e5', 'd5', 'c4', 'f5', 'f6', 'g4', 'h7'];

/**
 * Where the page sends what he says, and gets the words back while he still talks. The address holds a pass that opens one line,
 * once, within a quarter of an hour: the key itself stays here. The page decides where a piece ends (`manual`), never the service.
 */
export async function listenAt(rate: number): Promise<string> {
  if (!LISTEN_RATES.includes(rate)) throw new VoiceError(400, 'The sound of this microphone does not fit the listening service.');
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1/single-use-token/realtime_scribe`, { method: 'POST', headers: { 'xi-api-key': key() } });
  } catch (e) {
    if (e instanceof VoiceError) throw e;
    throw new VoiceError(502, 'Could not reach the listening service. Is the internet on?');
  }
  if (!res.ok) throw await failure(res, 'Listening');
  const { token } = (await res.json()) as { token?: string };
  if (!token) throw new VoiceError(502, 'The listening service gave no pass.');
  const q = new URLSearchParams({ model_id: 'scribe_v2_realtime', token, audio_format: `pcm_${rate}`, commit_strategy: 'manual', no_verbatim: 'true', language_code: 'en' });
  for (const w of CHESS_WORDS) q.append('keyterms', w);
  return `${BASE.replace('https:', 'wss:')}/v1/speech-to-text/realtime?${q}`;
}
