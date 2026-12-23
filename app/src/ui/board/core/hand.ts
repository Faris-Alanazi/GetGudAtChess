// The hand: what pressing, dragging and letting go mean on a board. Events go in, the new state of the hand comes out,
// and sometimes a deed: a move, a new piece put down, a piece taken off. Nothing here knows the page or React, so every
// rule can be tried by itself (hand.test.ts).
import type { Color } from '../../../contracts/types';
import { colorOf } from './placement';

/** What stands on the board, and what may be done with it right now. */
export interface Table {
  pieces: ReadonlyMap<string, string>;
  /** Whose pieces can be picked up; null: nobody's. */
  side: Color | 'both' | null;
  /** Where each piece may go; null: anywhere, and off the board (a position is being set up). */
  dests: ReadonlyMap<string, readonly string[]> | null;
}

/** The pointer that is down on the board (or on a new piece beside it). There is only ever one. */
export interface Press {
  pointer: number;
  /** Where it began; null: on a new piece beside the board. */
  from: string | null;
  /** The piece it holds. Null: none yet. He may press his piece while the bot still thinks; it is his when the answer is there. */
  letter: string | null;
  /** Where it began on the screen, and how many pixels away from there it becomes a drag. */
  x: number;
  y: number;
  slop: number;
  /** It went that far: a drag, not a tap. */
  far: boolean;
  /** The piece hangs under the pointer. */
  lifted: boolean;
  /** The square under the pointer; null: beside the board. */
  over: string | null;
  /** The piece was picked before this press: a tap on it lets it go. */
  again: boolean;
}

export interface Hand {
  /** The square whose piece is picked: it is coloured, and its legal squares are shown. */
  picked: string | null;
  press: Press | null;
}
export const EMPTY_HAND: Hand = { picked: null, press: null };

export type HandEvent =
  | { type: 'down'; pointer: number; square: string; x: number; y: number; slop: number }
  /** A new piece from beside the board. */
  | { type: 'fresh'; pointer: number; letter: string; x: number; y: number; slop: number }
  | { type: 'move'; pointer: number; square: string | null; x: number; y: number }
  | { type: 'up'; pointer: number; square: string | null }
  /** Escape, a cancelled pointer, a window that lost its focus. */
  | { type: 'letGo' }
  /** The position changed, or what may be moved in it. */
  | { type: 'table' };

export type Deed =
  /** `byHand`: he dropped the piece there, so it stands there already. */
  | { type: 'move'; from: string; to: string; byHand: boolean }
  | { type: 'place'; letter: string; to: string }
  | { type: 'remove'; from: string };

/** The piece on this square, when he may pick it up. */
function mine(t: Table, square: string): string | null {
  const letter = t.pieces.get(square);
  return letter && t.side && (t.side === 'both' || t.side === colorOf(letter)) ? letter : null;
}
const mayGo = (t: Table, from: string, to: string): boolean => from !== to && (t.dests ? !!t.dests.get(from)?.includes(to) : true);

const nothing = (hand: Hand): { hand: Hand; deed?: Deed } => ({ hand });
const done = (deed: Deed) => ({ hand: EMPTY_HAND, deed });

export function step(hand: Hand, e: HandEvent, t: Table): { hand: Hand; deed?: Deed } {
  const { picked, press } = hand;
  switch (e.type) {
    case 'down': {
      if (press) return nothing(hand);
      if (picked && mine(t, picked) && mayGo(t, picked, e.square)) return done({ type: 'move', from: picked, to: e.square, byHand: false });
      const letter = mine(t, e.square);
      const { pointer, x, y, slop, square } = e;
      return nothing({ picked: letter ? square : null, press: { pointer, from: square, letter, x, y, slop, far: false, lifted: false, over: square, again: picked === square } });
    }
    case 'fresh': {
      if (press) return nothing(hand);
      const { pointer, letter, x, y, slop } = e;
      return nothing({ picked: null, press: { pointer, from: null, letter, x, y, slop, far: false, lifted: false, over: null, again: false } });
    }
    case 'move': {
      if (press?.pointer !== e.pointer) return nothing(hand);
      const far = press.far || Math.hypot(e.x - press.x, e.y - press.y) >= press.slop;
      const lifted = far && press.letter !== null;
      if (far === press.far && lifted === press.lifted && e.square === press.over) return nothing(hand);
      return nothing({ picked, press: { ...press, far, lifted, over: e.square } });
    }
    case 'up': {
      if (press?.pointer !== e.pointer) return nothing(hand);
      const { from, letter, lifted, again } = press;
      const to = e.square;
      if (!letter) return nothing(EMPTY_HAND);
      if (from === null) return lifted && to ? done({ type: 'place', letter, to }) : nothing(EMPTY_HAND);
      if (!lifted) return nothing(again ? EMPTY_HAND : { picked, press: null });
      if (to === from) return nothing({ picked: from, press: null });
      if (to && mayGo(t, from, to)) return done({ type: 'move', from, to, byHand: true });
      return !to && !t.dests ? done({ type: 'remove', from }) : nothing(EMPTY_HAND);
    }
    case 'letGo':
      return nothing(press ? EMPTY_HAND : hand);
    case 'table': {
      // a new piece from beside the board does not depend on the position
      if (press?.from === null) return nothing(hand);
      if (press && press.letter === null) {
        // pressed too early: now it is his
        const letter = mine(t, press.from);
        return nothing(letter ? { picked: press.from, press: { ...press, letter, lifted: press.far } } : hand);
      }
      const still = press ? mine(t, press.from) === press.letter : !picked || !!mine(t, picked);
      return nothing(still ? hand : EMPTY_HAND);
    }
  }
}
