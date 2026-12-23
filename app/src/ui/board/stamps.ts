// How each move mark lands on its square. Every mark arrives like a rubber stamp: it starts large over the
// middle of the square and lands in its corner (the movement itself is in board-effects.css, one set of
// keyframes per mark, named cc-stamp-<mark>). This table holds what happens at the moment it lands.
import type { MarkKey } from './labels';

export interface Stamp {
  /** How long the whole stamp takes, in milliseconds. Never more than 700. */
  ms: number;
  /** The part of that time (0 to 1) after which the stamp hits the square: rings, sparks, flash and shake start then. */
  impact: number;
  /** Rings that spread from the square when it lands. */
  ring: 0 | 1 | 2;
  /** A burst of sparks (Brilliant only). */
  sparks: boolean;
  /** A short red flash over the whole board (Blunder only). */
  flash: boolean;
  /** How hard the board shakes, in pixels. 0: it does not. */
  shake: number;
}

export const STAMP: Record<MarkKey, Stamp> = {
  brilliant: { ms: 650, impact: 0.55, ring: 1, sparks: true, flash: false, shake: 3 },
  great: { ms: 600, impact: 0.55, ring: 2, sparks: false, flash: false, shake: 0 },
  best: { ms: 520, impact: 0.55, ring: 1, sparks: false, flash: false, shake: 0 },
  excellent: { ms: 420, impact: 0.6, ring: 0, sparks: false, flash: false, shake: 0 },
  good: { ms: 360, impact: 0.6, ring: 0, sparks: false, flash: false, shake: 0 },
  book: { ms: 560, impact: 0.6, ring: 0, sparks: false, flash: false, shake: 0 },
  inaccuracy: { ms: 520, impact: 0.45, ring: 0, sparks: false, flash: false, shake: 0 },
  mistake: { ms: 560, impact: 0.5, ring: 1, sparks: false, flash: false, shake: 2 },
  miss: { ms: 520, impact: 0.6, ring: 1, sparks: false, flash: false, shake: 0 },
  blunder: { ms: 680, impact: 0.45, ring: 1, sparks: false, flash: true, shake: 5 },
};

/** When, after the mark appears, its stamp hits the square (milliseconds). */
export function impactAt(key: MarkKey): number {
  return Math.round(STAMP[key].ms * STAMP[key].impact);
}
