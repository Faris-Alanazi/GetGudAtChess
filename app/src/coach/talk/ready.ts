// The questions the coach answers without any AI, with words worked out from his games (coach/brain/progress.ts). This finds the
// one he means when he asks in his own words.
import type { ReadyAnswer, ReadyId } from '../brain/progress';

export type { ReadyAnswer, ReadyId };

const plain = (s: string): string => s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** What gives a question away, looked through from top to bottom: "am I getting better" before "how do I get better". */
const SIGNS: [ReadyId, RegExp][] = [
  ['better', /\b(am i|are my|is my|have i|did i)\b.*\b(better|improv\w*|progress\w*|worse|working|helping)\b|\b(improving|getting better|getting worse|my progress)\b/],
  ['goal', /\b(goal|target|forecast|reach|get to|how long|when will)\b/],
  ['work', /\b(work on|train\w*|practi[sc]e|study|learn|focus|improve|get better|next|should i do)\b/],
  ['good', /\b(good at|strength\w*|strong\w*|best at|do well|doing well|proud)\b/],
  ['lose', /\b(los(e|es|ing|t|s|ses)|mistake\w*|blunder\w*|wrong|weak\w*|bad at|problem\w*|worst)\b/],
  ['all', /\b(explain|evaluation|everything|overview|summary|where do i stand|where am i|how am i|how good)\b/],
];

/**
 * The ready answer to what he said, or null. With a key only for the very words of the question: a question in his own words
 * deserves the whole coach. `alone`: there is no key, so the nearest one is the best there is.
 */
export function readyFor(text: string, ready: readonly ReadyAnswer[], alone: boolean): ReadyAnswer | null {
  const words = plain(text);
  const same = ready.find((r) => plain(r.ask) === words);
  if (same || !alone) return same ?? null;
  for (const [id, sign] of SIGNS) {
    const r = sign.test(words) ? ready.find((x) => x.id === id) : undefined;
    if (r) return r;
  }
  return null;
}

/** Without Claude he asked something else. `more`: there are questions to press. `off`: there is a key, but it is switched off. */
export const NO_KEY = (more: boolean, off = false): string[] => [
  `${more ? 'That one is too hard for me' : 'I can\'t answer that'} ${off ? 'while Claude is switched off. You can switch it on in Settings.' : 'without a Claude key. You can add one in Settings.'}`,
  ...(more ? ['Until then, ask me one of the questions below.'] : []),
];
