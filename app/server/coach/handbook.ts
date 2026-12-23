// The coach's standing instructions: pages of plain text in coach/handbook, and which of them belong to which kind of talk.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CoachMode } from '../../src/coach/protocol';
import type { SystemPart } from './claude';
import { getAppRoot } from './env';
import { playerFileText } from './playerFile';
import type { CoachSessionRecord } from './session';
import { learnText } from './toolKit';

const ALWAYS = ['identity', 'rules', 'style', 'tools'];

/** A lesson with a question open: one page of its own, and nothing about him or the answer. Quick, and cheap. */
export const LESSON_ASKS = ['lesson'];
/** Once the answer is out: the coach as everywhere else. */
export const LESSON_TELLS = [...ALWAYS, 'lesson-talk'];

/** Every page of a kind of talk. */
export const PAGES_FOR: Record<CoachMode, string[]> = {
  review: [...ALWAYS, 'review'],
  play: [...ALWAYS, 'play'],
  position: [...ALWAYS, 'position'],
  lesson: [...LESSON_ASKS, ...LESSON_TELLS],
  talk: [...ALWAYS, 'talk'],
};

export const pageText = (name: string): string => readFileSync(path.join(getAppRoot(), 'coach', 'handbook', `${name}.md`), 'utf8').trim();

export const loadHandbook = (pages: readonly string[]): string => pages.map(pageText).join('\n\n');

/** Kept for the next message: what never changes is read again for a tenth of the price. */
export const pagesPart = (pages: readonly string[]): SystemPart => ({ type: 'text', text: loadHandbook(pages), cache_control: { type: 'ephemeral' } });

/** The instructions of a talk stay as they were when it began: what stands before an answer may not change later. */
export async function systemOf(s: CoachSessionRecord, pages: readonly string[]): Promise<SystemPart[]> {
  if (s.playerFile === undefined) {
    s.playerFile = await playerFileText(s.id);
    learnText(s, s.playerFile);
  }
  return [
    pagesPart(pages),
    { type: 'text', text: `# The player file (facts read fresh from the player's saved data)\n\n${s.playerFile}`, cache_control: { type: 'ephemeral' } },
  ];
}
