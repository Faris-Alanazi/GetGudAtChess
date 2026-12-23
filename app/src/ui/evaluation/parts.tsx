// Building blocks of the Progress page.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { LedgerEvent, ProfileSpeed } from '../../contracts/types';
import { Board, type BoardShape } from '../board/Board';
import { Segmented, cx } from '../kit';

// ---------- speed choice ----------
const SPEED_KEY = 'cc-eval-speed';
export function useSpeed(initial?: ProfileSpeed | null): [ProfileSpeed, (s: ProfileSpeed) => void] {
  const [speed, setSpeed] = useState<ProfileSpeed>(() => {
    if (initial) return initial;
    try {
      const v = localStorage.getItem(SPEED_KEY);
      if (v === 'blitz' || v === 'rapid' || v === 'all') return v;
    } catch {
      /* ignore */
    }
    return 'all';
  });
  const set = (s: ProfileSpeed) => {
    setSpeed(s);
    try {
      localStorage.setItem(SPEED_KEY, s);
    } catch {
      /* ignore */
    }
  };
  return [speed, set];
}

/** `both`: false where blitz and rapid are never put together (Months). */
export function SpeedSwitch({ value, onChange, both = true }: { value: ProfileSpeed; onChange: (s: ProfileSpeed) => void; both?: boolean }) {
  return (
    <Segmented<ProfileSpeed>
      label="Game speed"
      value={value}
      onChange={onChange}
      options={[
        { value: 'rapid', label: 'Rapid' },
        { value: 'blitz', label: 'Blitz' },
        // blitz and rapid together: bullet and daily games never count on Progress, so "All" would promise more
        ...(both ? [{ value: 'all' as const, label: 'Both' }] : []),
      ]}
    />
  );
}

// ---------- rows that are closed until he opens them ----------
export function FoldList({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line/70">{children}</div>;
}

/**
 * One row of a FoldList: its name, a number at the right, and more below, which is only made once the row is open.
 * `sub` stands under the name, or with `flat` in a column of its own beside it (a table of many rows stays short).
 * `rows`: what opens are more rows of the same table. Without children there is nothing to open: the same row, and no arrow.
 */
export function FoldRow({ title, sub, right, flat, rows, children }: {
  title: ReactNode; sub?: ReactNode; right?: ReactNode; flat?: boolean; rows?: boolean; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const row = cx('flex w-full items-center gap-3 px-3 py-1.5 text-left', flat ? 'min-h-12 md:min-h-11' : 'min-h-12');
  const text = (
    <>
      <span className={cx('min-w-0 flex-1', flat && 'md:flex md:items-baseline md:gap-4')}>
        <span className={cx('block font-medium', flat && 'md:w-56 md:shrink-0')}>{title}</span>
        {sub && <span className={cx('block text-xs text-muted', flat && 'md:text-sm')}>{sub}</span>}
      </span>
      {right}
    </>
  );
  if (!children) return <div className={row}><span className="w-[18px] shrink-0" aria-hidden />{text}</div>;
  return (
    <div>
      <button className={cx(row, 'hover:bg-raised/50')} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={18} className="shrink-0 text-muted" aria-hidden /> : <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />}
        {text}
      </button>
      {open && <div className={rows ? 'divide-y divide-line/60 border-t border-line/60' : 'px-3 pb-4 pt-1'}>{children}</div>}
    </div>
  );
}

// ---------- dates ----------
export const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const longDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

// ---------- moments from his games ----------
/** A small board of the position before his move, from his side: a wrong move in red, the right one in green. */
export function MomentBoard({ fen, wrong, right }: { fen: string; wrong?: string; right?: string }) {
  const arrow = (uci: string, brush: 'red' | 'green'): BoardShape => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
  const shapes = [...(wrong ? [arrow(wrong, 'red')] : []), ...(right && right !== wrong ? [arrow(right, 'green')] : [])];
  // its own board for each position: a board that is given another one slides its pieces over, as if they had been moved
  return (
    <div className="pointer-events-none">
      <Board key={fen} picture fen={fen} orientation={fen.split(' ')[1] === 'b' ? 'black' : 'white'} movable="none" shapes={shapes} />
    </div>
  );
}

/** One of his moments as a small board; a press on it opens the game there. */
export function ExampleBoard({ ev }: { ev: LedgerEvent }) {
  return (
    <Link to={`/games/${encodeURIComponent(ev.gameId)}?ply=${ev.ply}`} title="Open the game at this move" className="block rounded-xl bg-raised/50 p-2 hover:bg-raised">
      <MomentBoard fen={ev.fenBefore} wrong={ev.playedUci} right={ev.bestUci} />
      <p className="mt-1.5 text-xs leading-snug">
        You played <b className="text-bad">{ev.playedSan}</b>
        {ev.bestSan && (
          <>
            . Better: <b className="text-good">{ev.bestSan}</b>
          </>
        )}
      </p>
    </Link>
  );
}
