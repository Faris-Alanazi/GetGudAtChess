// The coach offers exactly three English voices, and hears him through a line that is opened with a pass. No call to ElevenLabs here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LISTEN_RATES } from '../../src/coach/protocol';
import { ENGLISH_VOICES, listenAt, threeEnglishVoices, type AccountVoice } from './voice';

vi.mock('./env', () => ({ getKey: () => 'the-secret-key' }));

const v = (id: string, name: string, labels: Record<string, string> = {}, extra: Partial<AccountVoice> = {}): AccountVoice =>
  ({ voice_id: id, name, labels, preview_url: `https://example.test/${id}.mp3`, ...extra });

const [A, B, C] = ENGLISH_VOICES;

describe('threeEnglishVoices', () => {
  it('gives the three fixed English voices when the account list is not known', () => {
    const out = threeEnglishVoices(null);
    expect(out.map((x) => x.id)).toEqual(ENGLISH_VOICES.map((x) => x.id));
    expect(out.every((x) => !x.sampleUrl)).toBe(true);
  });

  it('always gives exactly three, and takes the samples from the account list', () => {
    const list = [v('frenchvoice01', 'Amélie', { language: 'fr', accent: 'parisian' }), v(A.id, 'George'), v(B.id, 'Sarah'), v(C.id, 'Brian'), v('englishvoice9', 'Extra', { language: 'en' })];
    const out = threeEnglishVoices(list);
    expect(out).toHaveLength(3);
    expect(out.map((x) => x.id)).toEqual([A.id, B.id, C.id]);
    expect(out[0].sampleUrl).toBe(`https://example.test/${A.id}.mp3`);
  });

  it('keeps the chosen voice first when it is English', () => {
    const list = [v(A.id, 'George'), v(B.id, 'Sarah'), v(C.id, 'Brian'), v('mychosenvoice1', 'Mine', { accent: 'british' })];
    expect(threeEnglishVoices(list, 'mychosenvoice1').map((x) => x.id)).toEqual(['mychosenvoice1', A.id, B.id]);
  });

  it('drops a chosen voice that is not English', () => {
    const list = [v(A.id, 'George'), v(B.id, 'Sarah'), v(C.id, 'Brian'), v('frenchvoice01', 'Amélie', { language: 'fr' })];
    expect(threeEnglishVoices(list, 'frenchvoice01').map((x) => x.id)).toEqual([A.id, B.id, C.id]);
  });

  it('fills from other English voices of the account when a fixed one is missing, never from other languages', () => {
    const list = [v(A.id, 'George'), v('spanishvoice1', 'Lucía', { language: 'es' }), v('englishvoice9', 'Extra', {}, { verified_languages: [{ language: 'en' }] })];
    expect(threeEnglishVoices(list).map((x) => x.id)).toEqual([A.id, 'englishvoice9', B.id]);
  });
});

describe('the listening line', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const service = (answer: () => Response | Promise<Response>) => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { calls.push({ url, init }); return answer(); });
    return calls;
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('gives an address with a pass that works once, never the key', async () => {
    const calls = service(() => json({ token: 'once-only' }));
    const url = new URL(await listenAt(16_000));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.elevenlabs.io/v1/single-use-token/realtime_scribe');
    expect(calls[0].init.headers).toEqual({ 'xi-api-key': 'the-secret-key' });
    expect(url.origin + url.pathname).toBe('wss://api.elevenlabs.io/v1/speech-to-text/realtime');
    expect(url.href).not.toContain('the-secret-key');
    // the page alone decides where a piece ends: a pause must never cut him off by itself
    expect(Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'keyterms')))
      .toEqual({ model_id: 'scribe_v2_realtime', token: 'once-only', audio_format: 'pcm_16000', commit_strategy: 'manual', no_verbatim: 'true', language_code: 'en' });
    expect(url.searchParams.getAll('keyterms')).toEqual(expect.arrayContaining(['send', 'knight', 'pawn', 'e4']));
  });

  it('takes every sound a microphone of this app may have, and nothing else', async () => {
    const calls = service(() => json({ token: 't' }));
    for (const r of LISTEN_RATES) expect(new URL(await listenAt(r)).searchParams.get('audio_format')).toBe(`pcm_${r}`);
    calls.length = 0;
    for (const r of [0, 96_000, NaN, '16000&token=x' as unknown as number]) await expect(listenAt(r)).rejects.toThrow('does not fit');
    expect(calls).toHaveLength(0);
  });

  it('says in plain words why he cannot be heard', async () => {
    service(() => json({ detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission speech_to_text.' } }, 401));
    await expect(listenAt(16_000)).rejects.toThrow('Your ElevenLabs key may not do this (listening).');
    service(() => json({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } }, 401));
    await expect(listenAt(16_000)).rejects.toThrow('The ElevenLabs key was not accepted.');
    service(() => { throw new TypeError('fetch failed'); });
    await expect(listenAt(16_000)).rejects.toThrow('Is the internet on?');
    service(() => json({}));
    await expect(listenAt(16_000)).rejects.toThrow('gave no pass');
  });
});
