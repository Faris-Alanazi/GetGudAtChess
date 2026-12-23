// How one row of the panel "Before every move" looks. Pure, so it can be tested without a browser.
import type { Finder, LineId } from '../../framework/lines';

export interface PanelState {
  /** Stays lit: the question that finds the move on the board (or, with `tone: 'stop'`, the one a stop is about). */
  lit?: Finder | null;
  tone?: 'found' | 'stop';
  /** A passing reminder: lit for a moment. */
  cue?: LineId | null;
  cueOn?: boolean;
  /** The move was not safe, and the better move is not known yet (a hint, a stop): the shield of every row is marked. */
  shields?: boolean;
}

export type RowLook = 'plain' | 'cue' | 'found' | 'stop';

export function rowLook(id: LineId, s: PanelState): RowLook {
  if (s.lit?.line === id) return s.tone === 'stop' ? 'stop' : 'found';
  if (s.cueOn && s.cue === id) return 'cue';
  return 'plain';
}

/** A word of a row is marked when the move on the board shows it. */
export function wordOn(id: LineId, word: string, lit: Finder | null | undefined): boolean {
  return !!lit && lit.line === id && lit.words.includes(word);
}

/** The shield at the end of a row is marked: on every row for a move that was not safe, or on the lit row once answered. */
export function shieldOn(id: LineId, s: PanelState): boolean {
  return !!s.shields || (!!s.lit && s.lit.line === id && !!s.lit.safe);
}

/** The Safe? sentence shows under the lit row only (never under a passing reminder: the panel would jump). */
export function safeLineOn(id: LineId, s: PanelState): boolean {
  const look = rowLook(id, s);
  return look === 'found' || look === 'stop';
}
