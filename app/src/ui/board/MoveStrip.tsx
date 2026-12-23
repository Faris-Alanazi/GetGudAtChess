import { useEffect, useRef } from 'react';
import type { MoveLabel } from '../../contracts/types';
import { markInfo, type Special } from './labels';
import { MarkGlyph } from './MarkGlyph';
import { moveRows } from './moveRows';

export interface MoveStripProps {
  moves: { ply: number; san: string; label?: MoveLabel; special?: Special | null; book?: boolean }[];
  current: number;
  onSelect: (ply: number) => void;
}

/** One row: a 28 px button and the 2 px gap under it. */
export const MOVE_ROW = 30;

/**
 * The moves of a game as a wrapping list; marks show the move labels. Every `ply` here (the moves, `current`,
 * `onSelect`) is the game's own half-move number (core/pgn.ts), not a count of moves from the start. The list is as
 * long as its moves; where there is less room it scrolls, and the move on the board stays in view. (Its place in the
 * panel beside the board: frame/MovesPart.tsx.)
 */
export function MoveStrip({ moves, current, onSelect }: MoveStripProps) {
  const box = useRef<HTMLDivElement>(null);

  // also when the room changes: what stands above the list is longer or shorter at every step
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const keep = () => {
      const on = el.querySelector<HTMLElement>('[aria-current="true"]');
      if (!on) { el.scrollTop = 0; return; }
      const b = el.getBoundingClientRect();
      const r = on.getBoundingClientRect();
      if (r.top >= b.top && r.bottom <= b.bottom) return;
      // to the middle, and there on a whole row: no row cut in half at the top
      el.scrollTop = Math.round((el.scrollTop + r.top - b.top - b.height / 2 + r.height / 2) / MOVE_ROW) * MOVE_ROW;
    };
    keep();
    const ro = new ResizeObserver(keep);
    ro.observe(el);
    return () => ro.disconnect();
  }, [current, moves.length]);

  // numbered by the game's own plies: a game set up with Black to move at move 30 starts "30. … Nf6"
  const rows = moveRows(moves);

  const chip = (m?: MoveStripProps['moves'][number]) => {
    if (!m) return <span />;
    // Every move shows the sign of its mark, in the mark's own colour.
    const info = markInfo(m.label, m.special, m.book);
    return (
      <button
        onClick={() => onSelect(m.ply)}
        aria-current={m.ply === current}
        className="move-chip flex min-h-7 items-center justify-between gap-1 rounded-lg px-2 text-left text-sm hover:bg-raised"
        title={info ? `${info.name}. ${info.help}` : undefined}
      >
        <span className="font-medium">{m.san}</span>
        {info && (
          <span className="flex items-center text-xs font-bold" style={{ color: info.color }}>
            <MarkGlyph info={info} size={12} />
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={box} className="min-h-0 overflow-y-auto pr-1">
      <div className="grid grid-cols-[2.25rem_1fr_1fr] gap-x-1 gap-y-0.5">
        {rows.map((r) => (
          <div key={r.n} className="contents">
            <span className="flex items-center justify-end pr-1 text-xs text-muted tabular">{r.n}.</span>
            {r.blackFirst ? <span className="flex min-h-7 items-center px-2 text-sm text-muted" aria-hidden>…</span> : chip(r.w)}
            {chip(r.b)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default MoveStrip;
