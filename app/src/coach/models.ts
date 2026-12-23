// The names of the Claude models he can choose from, in his words, and what he gets at each effort level. The server says which
// ones there are, and where each of them is best (server/coach/models.ts).
import type { Effort } from './protocol';

const WORDS: Record<string, string> = {
  'claude-opus-5-6': 'Opus 5.6: the best teacher',
  'claude-sonnet-5-6': 'Sonnet 5.6: explains less, at half the price',
  'claude-haiku-5-5': 'Haiku 5.5: almost free, but it makes mistakes',
};
/** A model this page has no words for yet goes by its own name: "claude-sonnet-6-1" is "Sonnet 6.1". */
export function modelWords(id: string): string {
  const x = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/.exec(id);
  return WORDS[id] ?? (x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? `.${x[3]}` : ''}` : id);
}

const NAMES: Record<Effort, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
export const effortName = (e: Effort): string => NAMES[e];

/**
 * Measured on 23 December 2026: 27 questions for each, the likely ones asked twice, every answer marked blind. The seconds until
 * his first sentence (half of them were quicker), the cents for an answer, and what more thinking brought.
 */
const MEASURED: Record<string, Record<Effort, readonly [seconds: number, cents: number, words: string] | string>> = {
  'claude-opus-5-6': {
    low: [4, 4, 'The best balance: more thinking made him slower, not better.'],
    medium: [5, 4, 'In our test no better than Low.'],
    high: [6, 4, 'In our test no better than Low.'],
    xhigh: [9, 6, 'A little better for a hard position on the board, and no better for anything else.'],
    max: [37, 18, 'In our test no better than Extra high.'],
  },
  'claude-sonnet-5-6': {
    low: [6, 2, 'Medium was a little better for the same wait.'],
    medium: [6, 2, 'The best balance for this model.'],
    high: [10, 3, 'A little better than Medium, but you wait longer.'],
    xhigh: [17, 4, 'In our test hardly better than High.'],
    max: [48, 11, 'In our test no better than Extra high.'],
  },
  'claude-haiku-5-5': {
    low: [5, 0, 'One answer in four was wrong in our test. High makes fewer mistakes.'],
    medium: [5, 0, 'One answer in five was wrong in our test. High makes fewer mistakes.'],
    high: [8, 0, 'The best balance for this model, but one answer in nine was wrong in our test.'],
    xhigh: [14, 0, 'Fewer mistakes, but Opus answers sooner and explains better.'],
    max: 'Far too slow to talk with: it did not get to the end of our test.',
  },
};
/** What this level means with this model: the wait, the price, and whether it is worth it. A model that was not measured has none. */
export function effortWords(model: string, e: Effort): string {
  const m = MEASURED[model]?.[e];
  if (!m) return 'The more he thinks, the longer you wait and the more it costs.';
  if (typeof m === 'string') return m;
  return `He starts to answer after about ${m[0]} seconds, and an answer costs ${m[1] ? `about ${m[1]} cents` : 'less than a cent'}. ${m[2]}`;
}
