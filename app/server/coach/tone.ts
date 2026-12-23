// How he wants the coach to talk: chosen once in the app, for every talk. It is told when a talk begins and when he has changed
// it, so that "stop the jokes" in the middle of a talk is not undone by the next message.
import { STYLES, isStyle, type Style } from '../../src/coach/brain/talk';
import { appSettings } from './data';
import type { CoachSessionRecord } from './session';

export const toneOf = (raw: unknown): Style | undefined => (isStyle(raw) ? raw : undefined);

/** `wanted`: the tone the page sends along; else the one that is saved. */
export async function toneNote(s: CoachSessionRecord, wanted?: unknown): Promise<string> {
  const tone = toneOf(wanted) ?? toneOf((await appSettings()).coachStyle) ?? 'straight';
  if (s.tone === tone) return '';
  s.tone = tone;
  return `[Tone] ${tone}: ${STYLES.find((x) => x.id === tone)!.what}`;
}
