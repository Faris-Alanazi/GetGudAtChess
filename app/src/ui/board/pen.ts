// The pen: one drawing switch shared by every board on screen. While it is on, a tap colours a square and a
// drag draws an arrow, in the picked colour, and pieces do not move. With a mouse the right button draws at any
// time, pen or not. Nothing is saved: drawings are notes for the position on the board.
import { create } from 'zustand';

export type PenColour = 'red' | 'blue' | 'orange' | 'green';
/** The colours offered. No yellow: it is the last-move colour and disappears on those squares. */
export const PEN_COLOURS: PenColour[] = ['red', 'blue', 'orange', 'green'];

interface PenState {
  on: boolean;
  brush: PenColour;
  /** Every board clears its drawings when this number changes. */
  wipe: number;
  set(on: boolean): void;
  setBrush(brush: PenColour): void;
  clear(): void;
}

export const usePen = create<PenState>((set) => ({
  on: false,
  brush: 'red',
  wipe: 0,
  set: (on) => set({ on }),
  setBrush: (brush) => set({ brush }),
  clear: () => set((s) => ({ wipe: s.wipe + 1 })),
}));
