// The coach's voice through ElevenLabs (plain fetch, key sent only as the xi-api-key header).
import { getKey } from './env';

const BASE = 'https://api.elevenlabs.io';
export const STT_MODEL = 'scribe_v2';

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
  if (res.status === 401) return new VoiceError(401, 'The ElevenLabs key was not accepted.');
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

/** Speech to text: recorded audio in, words out. */
export async function transcribe(audio: Buffer, mime: string): Promise<string> {
  if (audio.length < 200) throw new VoiceError(400, 'The recording is empty.');
  if (audio.length > 15 * 1024 * 1024) throw new VoiceError(400, 'The recording is too long.');
  const type = /^audio\/[a-z0-9.+-]+/i.exec(mime)?.[0] ?? 'audio/webm';
  const ext = type.includes('mpeg') || type.includes('mp3') ? 'mp3' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : type.includes('mp4') ? 'm4a' : 'webm';
  const form = new FormData();
  form.append('model_id', STT_MODEL);
  form.append('tag_audio_events', 'false');
  form.append('file', new Blob([new Uint8Array(audio)], { type }), `speech.${ext}`);
  const res = await fetch(`${BASE}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': key() }, body: form });
  if (!res.ok) throw await failure(res, 'Listening');
  const j = (await res.json()) as { text?: string };
  return (j.text ?? '').trim();
}
