// The three looks: one question asked three times, "what can be taken?". "Can take" always means "take and come
// out ahead", with the whole trade played out: the existing danger rule (core/vision.ts, core/trade.ts). This file
// only sorts that rule's answers into three marks for one viewer; it adds no chess rule of its own.
//   red       a piece of the viewer that the other side can take (shown when the viewer is to move): Threat?
//   blue      a piece of the other side that the viewer can take (same moment): Chance?, Take
//   red ring  right after the viewer's own move: a piece of the viewer that the other side can take now: Safe?
import type { Color } from '../contracts/types';
import { dangerOn, dangerSentence, pictureOf, type Danger } from '../core/vision';

export type LookTone = 'red' | 'blue' | 'ring';

/** What each mark means, in one line each, in the words of the questions. `ring`: a dashed circle round the piece. */
export const LOOK_LINES: { tone: LookTone; title: string; text: string; ring: boolean }[] = [
  { tone: 'red', title: 'Red', text: 'What of mine can they take? (Threat?)', ring: false },
  { tone: 'blue', title: 'Blue', text: 'What of theirs can I take? (Chance?)', ring: false },
  { tone: 'ring', title: 'Red ring', text: 'Safe? After my move, what of mine can they take?', ring: true },
];

/** The colour of each mark: the ring is red too. */
export const LOOK_DOT: Record<LookTone, string> = { red: '#d81e1e', blue: '#0f73cf', ring: '#d81e1e' };

/** The colours switch's tooltip on the game pages. */
export const LOOKS_TITLE = 'The questions, painted on the board: red, what of mine they can take (Threat?); blue, what of theirs I can take (Chance? · Take); a red ring, what of mine they can take after my move (Safe?).';
/** The same, under the list on the Train page. */
export const LOOKS_TRAIN_HELP = 'The same colours as the questions above: red, what they can take (Threat?); blue, what I can take (Chance? · Take); a red ring, what they can take after my move (Safe?).';
/** square: the piece that can be taken; by: the piece that takes it; gain: what the taker wins (pawn = 1). */
export interface LookMark { tone: LookTone; square: string; by: string; gain: number; text: string }

/** How many marks per colour the pages show. The functions below return all of them. */
export const LOOKS_SHOWN = 3;

const toMoveOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** The danger list of a position, sorted into colours for `viewer`, who is (or is not) the side to move. */
function marksOf(danger: Danger[], fenAfter: string, viewer: Color, viewerToMove: boolean): LookMark[] {
  const out: LookMark[] = [];
  for (const d of danger) {
    if (d.role === 'king') continue;
    const mine = d.color === viewer;
    let tone: LookTone | null;
    if (viewerToMove) tone = mine ? 'red' : 'blue';
    else tone = mine ? 'ring' : null;
    if (!tone) continue;
    out.push({ tone, square: d.square, by: d.by, gain: d.gain, text: dangerSentence(d, fenAfter, viewer) });
  }
  return out.sort((a, b) => b.gain - a.gain || (a.square < b.square ? -1 : a.square > b.square ? 1 : 0));
}

/** After a move: the other side moved -> red and blue for `viewer`; `viewer` moved -> the red ring. */
export function looksAfterMove(fenBefore: string, uci: string, viewer: Color): LookMark[] {
  const p = pictureOf(fenBefore, uci);
  if (!p) return [];
  return marksOf(p.danger, p.fenAfter, viewer, p.mover !== viewer);
}

/** No move known: `viewer` to move -> red and blue; the other side to move -> the red ring. */
export function looksOnPosition(fen: string, viewer: Color): LookMark[] {
  let danger: Danger[];
  try {
    danger = dangerOn(fen);
  } catch {
    return [];
  }
  return marksOf(danger, fen, viewer, toMoveOf(fen) === viewer);
}
