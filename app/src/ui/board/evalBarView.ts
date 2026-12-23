// What the score bar beside the board shows (EvalBar.tsx draws it), worked out from White's winning chance and, when
// the engine sees a forced mate, the number of moves to it. Kept apart from the drawing so it can be tested.
// The bar keeps the app's one mapping between score and winning chance (core/win.ts): the light part is White's
// winning chance, and the number is the score in pawns that goes with it, seen from White's side ("+0.4", "−1.5").
import type { Color } from '../../contracts/types';
import { formatScore, scoreFromWin } from '../../core';

export interface EvalBarView {
  /** How much of the bar is White's colour, 0..100. A forced mate or a finished game fills it to the end. */
  white: number;
  /** The side that is better, whose end of the bar shows the number (White when level). */
  leader: Color;
  /** "+0.4", "−1.5", "0.0", "+10+" (the ceiling), "M3" / "−M3" (mate), "1–0" / "0–1" (checkmate on the board);
   * empty while there is no score. */
  text: string;
  /** The same in words, for screen readers and the mouse-over tip. */
  label: string;
}

/**
 * `whiteWin`: White's winning chance 0..100, undefined while there is no score yet. Exactly 100 or 0 only comes from a
 * checkmate on the board (an engine score stops at about 97.5). `mate`: moves to mate; its sign is not used (pages
 * give it from White's side or from the side to move), because the side that mates is always the one that is ahead.
 */
export function evalBarView(whiteWin: number | undefined, mate?: number): EvalBarView {
  if (whiteWin === undefined || !Number.isFinite(whiteWin)) {
    return { white: 50, leader: 'white', text: '', label: 'Evaluation: not worked out yet' };
  }
  const w = Math.max(0, Math.min(100, whiteWin));
  const leader: Color = w >= 50 ? 'white' : 'black';
  const side = leader === 'white' ? 'White' : 'Black';
  const full = leader === 'white' ? 100 : 0;
  if (mate) {
    const n = Math.abs(mate);
    return { white: full, leader, text: `${leader === 'white' ? '' : '−'}M${n}`, label: `Evaluation: ${side} can force mate in ${n}` };
  }
  if (w === 100 || w === 0) {
    return { white: w, leader, text: leader === 'white' ? '1–0' : '0–1', label: `Evaluation: ${side} has won by checkmate` };
  }
  const pawns = scoreFromWin(w);
  const text = formatScore(pawns, { short: true });
  if (text === '0.0') return { white: w, leader, text, label: 'Evaluation: 0.0, the position is equal' };
  const abs = Math.abs(pawns);
  const how = abs < 1 ? 'slightly better' : abs < 2 ? 'better' : abs < 5 ? 'much better' : 'winning';
  const chance = Math.round(leader === 'white' ? w : 100 - w);
  return { white: w, leader, text, label: `Evaluation: ${formatScore(pawns)}, ${side} is ${how} (winning chance ${chance}%)` };
}
