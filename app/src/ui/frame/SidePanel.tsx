// The panel beside the board, one build for every board page, always in the same order: a top bar of one height (the way
// back, the page's name, a small badge, the page's own buttons at the right end), what the page says, the moves, the
// buttons he can press now, the coach. Every page takes its buttons and the room inside its parts from here, so a border
// or a button is the same on all of them.
// It says what it has to say and ends there: no empty hole in the middle, no button that does nothing.
// It is never taller than the board: then what it
// says scrolls, and the moves and the buttons stay in view. `tall`: he steps through moves here and the words change at
// every step, so the panel is as tall as the board, the moves take the room that is left, and the buttons stand still.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cx } from '../kit';

/** The buttons of the panels: a square step button, a small button, the one gold button that goes on. */
export const PANEL_STEP = 'flex h-9 flex-1 items-center justify-center rounded-lg bg-raised text-ink hover:bg-line disabled:opacity-40';
export const PANEL_SMALL = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 text-sm hover:bg-line/60 disabled:opacity-40';
export const PANEL_GOLD = 'flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 text-sm font-semibold text-deep hover:brightness-110 disabled:opacity-40';
/** Any other button of the bar at the bottom. */
export const PANEL_BAR = 'flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-raised px-3 text-sm text-ink hover:bg-line disabled:opacity-40';
/** The small gold button inside a part: the one thing to press there. */
export const PANEL_SMALL_GOLD = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-sm font-semibold text-deep hover:brightness-110 disabled:opacity-40';
/** A small square button at the end of the step buttons (the bin). */
export const PANEL_ICON = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-raised text-muted hover:bg-line hover:text-ink disabled:opacity-40';
/** A part of the panel: the same room inside, and the line under it. */
export const PANEL_PART = 'border-b border-line px-3 py-2.5';

const BACK = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-raised text-ink hover:bg-line';

export function SidePanel({ back, title, badge, right, head, under, children, moves, note, controls, foot, tall }: {
  /** Where the arrow leads, and its name for the mouse-over tip ("My games"). `press`: it does something else (Play pauses the game). */
  back?: { to: string; label: string } | { press: () => void; label: string };
  title: ReactNode;
  /** A small badge after the name ("3 of 10"). */
  badge?: ReactNode;
  /** The page's own buttons, at the right end of the top bar. */
  right?: ReactNode;
  /** A second line of the top bar (the clock and the score of a run). */
  head?: ReactNode;
  /** A part under the top bar that never scrolls away (the move on the board). */
  under?: ReactNode;
  children?: ReactNode;
  /** The list of moves (MovesPart.tsx). */
  moves?: ReactNode;
  /** A line over the buttons: what was saved, what is still missing. */
  note?: ReactNode;
  /** The buttons at the bottom: only those that do something now. */
  controls?: ReactNode;
  /** A part under the buttons (the coach). */
  foot?: ReactNode;
  /** As tall as the board, whatever it says. */
  tall?: boolean;
}) {
  return (
    <div data-side data-tall={tall || undefined}
      className={cx('group/side flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-surface', tall ? 'h-full' : 'max-h-full')}>
      <div className="shrink-0 border-b border-line px-3 py-2" data-side-top>
        <div className="flex min-h-8 items-center gap-2">
          {back && 'to' in back && (
            <Link to={back.to} title={back.label} aria-label={`Back to ${back.label}`} className={BACK}>
              <ArrowLeft size={16} aria-hidden />
            </Link>
          )}
          {back && 'press' in back && (
            <button type="button" onClick={back.press} title={back.label} aria-label={back.label} className={BACK}>
              <ArrowLeft size={16} aria-hidden />
            </button>
          )}
          <h1 className="min-w-0 truncate text-[15px] font-semibold">{title}</h1>
          {badge}
          {right && <div className="ml-auto flex shrink-0 items-center gap-1.5">{right}</div>}
        </div>
        {head}
      </div>
      {under && <div className="shrink-0 border-b border-line px-3 py-2.5" data-side-under>{under}</div>}
      {/* a part ends with a line and the moves begin with one: they lie on each other */}
      <div className={cx('-mb-px min-h-0 overflow-y-auto', tall && !moves && 'flex-1')} data-side-body>{children}</div>
      {moves}
      {(note || controls) && (
        <div className="mt-auto shrink-0 border-t border-line px-3 py-2">
          {note && <div className={controls ? 'mb-2 text-sm' : 'text-sm'} role="status" data-side-note>{note}</div>}
          {controls && <div className="flex flex-wrap gap-1.5" data-controls>{controls}</div>}
        </div>
      )}
      {foot}
    </div>
  );
}
