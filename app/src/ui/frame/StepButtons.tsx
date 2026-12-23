// The four step buttons at the bottom of the panel beside the board: to the start, back, next, to the end. One build
// for every board page, so they look, read and switch off the same way everywhere.
import type { ReactNode } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { PANEL_STEP } from './SidePanel';

export function StepButtons({ at, last, go, children }: {
  /** Where the board stands (0 = the start), and the last place there is. */
  at: number;
  last: number;
  go: (to: number) => void;
  /** The page's own button at the end of the row (the bin). */
  children?: ReactNode;
}) {
  const start = at <= 0;
  const end = at >= last;
  return (
    <>
      <button type="button" className={PANEL_STEP} disabled={start} onClick={() => go(0)} title="The start (Home)" aria-label="Go to the start"><ChevronFirst size={18} aria-hidden /></button>
      <button type="button" className={PANEL_STEP} disabled={start} onClick={() => go(at - 1)} title="Back (left arrow key, or the mouse wheel over the board)" aria-label="Back one move"><ChevronLeft size={18} aria-hidden /></button>
      <button type="button" className={PANEL_STEP} disabled={end} onClick={() => go(at + 1)} title="Next (right arrow key, or the mouse wheel over the board)" aria-label="Forward one move"><ChevronRight size={18} aria-hidden /></button>
      <button type="button" className={PANEL_STEP} disabled={end} onClick={() => go(last)} title="The last move (End)" aria-label="Go to the last move"><ChevronLast size={18} aria-hidden /></button>
      {children}
    </>
  );
}
