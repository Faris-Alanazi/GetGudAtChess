// One short line under a move's winning chance: how many points it lost, and what its mark means in numbers.
// The cut-offs come from LABELS and MISTAKE_LOSS (contracts/config.ts) and follow labelFor (core/win.ts) and the
// "missed" rule of core/analyse.ts exactly. Book, brilliant and great moves get no line.
import { LABELS, MISTAKE_LOSS } from '../../contracts/config';
import type { MoveLabel } from '../../contracts/types';

// Best is the engine's first choice, whatever it lost; so the first cut-off a loss can sit next to is 0 itself.
const CUTS = [0, LABELS.excellent, LABELS.good, LABELS.inaccuracy, LABELS.mistake, MISTAKE_LOSS];

/** The loss as a number to read: whole, unless rounding would put it on the other side of a cut-off. */
function points(loss: number): string {
  const near = CUTS.some((c) => Math.abs(loss - c) < 0.5 && Math.round(loss) !== loss);
  const s = near ? loss.toFixed(1).replace(/\.0$/, '') : String(Math.round(loss));
  return `${s} ${s === '1' ? 'point' : 'points'}`;
}

const MEANING: Record<MoveLabel, string> = {
  best: `The engine's first choice is best.`,
  excellent: `Any other move losing up to ${LABELS.excellent} is excellent.`,
  good: `More than ${LABELS.excellent} and up to ${LABELS.good} is good.`,
  inaccuracy: `More than ${LABELS.good} and up to ${LABELS.inaccuracy} is an inaccuracy.`,
  mistake: `More than ${LABELS.inaccuracy} and up to ${LABELS.mistake} is a mistake.`,
  blunder: `More than ${LABELS.mistake} is a blunder.`,
  miss: `The move before lost ${MISTAKE_LOSS} or more, and this one lost ${MISTAKE_LOSS} or more too: that is a missed chance.`,
};

/** "You lost 31 points of winning chance. More than 20 is a blunder." Null for book, brilliant and great moves, and for a move without a mark. */
export function markNumbersLine(rec: { loss: number; label?: MoveLabel; isPlayer: boolean }, special: unknown, isBook: boolean): string | null {
  if (isBook || special || !rec.label) return null;
  const who = rec.isPlayer ? 'You' : 'Your opponent';
  const lost = rec.loss < 0.05 ? `${who} lost 0 points of winning chance.` : `${who} lost ${points(rec.loss)} of winning chance.`;
  return `${lost} ${MEANING[rec.label]}`;
}
