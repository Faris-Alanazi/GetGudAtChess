// Small pieces of the openings pages: the board marks of a move, move texts, a small board that only shows a position,
// the name of the variation on the board (it glows for a moment when it changes), and the key of the colours.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Color } from '../../contracts/types';
import { nameAfter } from '../../course/names';
import { moveLabel, START_FEN } from '../../course/trainer';
import type { CourseDraw } from '../../course/types';
import { playOut } from '../../course/walk';
import { ARROW_COLOR, Board, type BoardShape, type Brush } from '../board/Board';
import { cx } from '../kit';
import { brushOf } from './colours';

/** The marks of a move of the course, in the course's colours on screen (colours.ts: its own arrows are blue). */
export const shapesOf = (draw: CourseDraw[] | undefined): BoardShape[] =>
  (draw ?? []).map((d) => (d.to ? { orig: d.from, dest: d.to, brush: brushOf(d.tone) } : { orig: d.from, brush: brushOf(d.tone) }));

/** An arrow for a move given as uci. */
export const arrowOf = (uci: string, brush: Brush): BoardShape => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });

/** "3.e5", "3...c5" */
export const moveText = (ply: number, san: string): string => `${moveLabel(ply)}${san}`;

/** Some moves in a row, each with its number: "4.dxc5 5.Nf3", "3...Nf6 4...exd4". */
export const movesText = (nodes: { ply: number; san: string }[]): string => nodes.map((n) => moveText(n.ply, n.san)).join(' ');

/** The position after some moves from the start. */
export const fenAfter = (sans: string[]): string => playOut(sans).at(-1)?.fen ?? START_FEN;

/** A small board that only shows a position. */
export function MiniBoard({ sans, side, draw, className }: { sans: string[]; side: Color; draw?: CourseDraw[]; className?: string }) {
  const fen = useMemo(() => fenAfter(sans), [sans]);
  return (
    <div className={cx('w-full', className ?? 'max-w-[260px]')}>
      <Board picture fen={fen} orientation={side} movable="none" shapes={shapesOf(draw)} />
    </div>
  );
}

/** The name of what stands on the board, inside the opening ("Advance Variation"). It glows when it changes. */
export function VariationName({ title, own, name }: { title: string; /** The name of the position where the opening starts. */ own: string | undefined; name: string | undefined }) {
  const more = nameAfter(name, title, own);
  const [glow, setGlow] = useState(0);
  const prev = useRef(more);
  useEffect(() => {
    if (prev.current === more) return;
    prev.current = more;
    setGlow((g) => g + 1);
  }, [more]);
  if (!more) return null;
  return (
    <p className="mb-1 truncate text-[13px] text-muted" title={name} data-variation aria-live="polite">
      <span key={glow} className={cx('rounded', glow > 0 && 'cc-name-new')}>{more}</span>
    </p>
  );
}

/** What the colours on the openings board mean (the "Key" tool). */
export function CourseKey({ onClose }: { onClose: () => void }) {
  const row = (swatch: ReactNode, text: string) => (
    <div className="grid grid-cols-[2rem_1fr] items-center gap-2.5">
      {swatch}
      <p className="text-sm">{text}</p>
    </div>
  );
  const bar = (c: string) => <span className="h-2 rounded" style={{ background: c }} />;
  return (
    <div role="dialog" aria-label="Colour key" className="absolute left-full top-0 z-30 ml-2 w-64 space-y-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
      {row(bar(ARROW_COLOR.blue), "Blue: the course's move or plan.")}
      {row(bar(ARROW_COLOR.green), "Green: the engine's best move for you.")}
      {row(bar(ARROW_COLOR.red), 'Red: what they aim at.')}
      {row(bar(ARROW_COLOR.yellow), 'Gold: the reply you point at.')}
      <button type="button" onClick={onClose} className="w-full rounded-md bg-raised py-1 text-sm text-muted hover:text-ink">Close</button>
    </div>
  );
}
