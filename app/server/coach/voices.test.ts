// The coach offers exactly three English voices. No call to ElevenLabs here.
import { describe, expect, it } from 'vitest';
import { ENGLISH_VOICES, threeEnglishVoices, type AccountVoice } from './voice';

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
