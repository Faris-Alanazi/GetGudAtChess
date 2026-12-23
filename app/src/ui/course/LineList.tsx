// The lines of an opening beside the board, in groups: one row for each main reply of the other side ("2.d4 3.e5 Advance"),
// with a dot for each of its lines; the group he works in is open. A line is named by the other side's replies only,
// so the list gives nothing of his own moves away in Practice.
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { groupOf, type LineGroup } from '../../course/groups';
import { wayName } from '../../course/names';
import { LEARNED_AFTER, lineState, progressLabel, type LineState } from '../../course/trainer';
import { cx } from '../kit';
import type { Ctx } from './ctx';
import { moveText, movesText } from './parts';

const DOT: Record<LineState, string> = {
  new: 'border border-muted/60',
  started: 'border border-muted/60 bg-muted/50',
  learned: 'bg-good',
  due: 'bg-warn',
};

/** What a group is called: "Advance" for 3.e5. */
export const groupName = (ctx: Pick<Ctx, 'names' | 'tree'>, g: LineGroup): string => (ctx.names ? wayName(ctx.names, ctx.tree, g.head) : '');

/** Scrolls the list into view, wherever it stands in the panel. */
export const showLines = () => document.querySelector('[data-lines]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });

/** A row he presses stays under his hand, though what stands above it changes its height with every line. */
function useHeld() {
  const held = useRef<{ row: HTMLElement; body: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const h = held.current;
    if (h) h.body.scrollTop += h.row.getBoundingClientRect().top - h.top;
  });
  return (e: MouseEvent) => {
    const row = (e.target as HTMLElement).closest('button');
    const body = row?.closest<HTMLElement>('[data-side-body]');
    if (!row || !body) return;
    const h = { row, body, top: row.getBoundingClientRect().top };
    held.current = h;
    // the browser has its own way to hold a scrolled part: both together would move it twice
    body.style.overflowAnchor = 'none';
    window.setTimeout(() => {
      if (held.current !== h) return;
      held.current = null;
      body.style.overflowAnchor = '';
    }, 250);
  };
}

export function LineList({ ctx, current, onPick }: { ctx: Ctx; current: string | null; onPick: (id: string) => void }) {
  const { groups, progress } = ctx;
  const now = Date.now();
  const home = current ? groupOf(groups, current)?.head : undefined;
  // the group he opened himself (null: he closed the one that was open); it follows the line again when that changes
  const [chosen, setChosen] = useState<{ for: string | null; path: string | null } | null>(null);
  const open = chosen && chosen.for === current ? chosen.path : (home?.path ?? null);
  const hold = useHeld();
  // a group of many lines: smaller dots in the whole list, so that its name keeps its room
  const small = groups.some((g) => g.rows.length > 8);
  return (
    <div data-lines className="px-1.5 py-2" onClickCapture={hold}>
      <p className="mb-1 px-1.5 text-[13px] text-muted">All lines</p>
      <ul>
        {groups.map((g, i) => {
          const called = groupName(ctx, g);
          const single = g.rows.length === 1;
          const isOpen = !single && open === g.head.path;
          const on = single && g.rows[0].id === current;
          const Chevron = isOpen ? ChevronDown : ChevronRight;
          return (
            <li key={g.head.path}>
              <button type="button" data-group={g.head.path} {...(single ? { 'data-line': g.rows[0].id, 'aria-current': on || undefined } : { 'aria-expanded': isOpen })}
                onClick={() => (single ? onPick(g.rows[0].id) : setChosen({ for: current, path: isOpen ? null : g.head.path }))}
                className={cx('flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left text-[14px]', on ? 'bg-accent/15 ring-1 ring-accent/50' : 'hover:bg-raised')}>
                <Chevron size={14} className={cx('shrink-0 text-muted', single && 'invisible')} aria-hidden />
                <span className="shrink-0">
                  {g.way.length > 1 && <span className="text-muted">{movesText(g.way.slice(0, -1))} </span>}
                  <b>{moveText(g.head.ply, g.head.san)}</b>
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{i > 0 && called === groupName(ctx, groups[i - 1]) ? '' : called}</span>
                <span className={cx('flex shrink-0 items-center', small ? 'gap-[2px]' : 'gap-[3px]')}>
                  {g.rows.map((r) => {
                    const s = lineState(progress[r.id], now);
                    return <span key={r.id} className={cx('rounded-full', small ? 'h-[5px] w-[5px]' : 'h-[7px] w-[7px]', DOT[s])} title={progressLabel(progress[r.id], now)} />;
                  })}
                </span>
              </button>
              {isOpen && (
                <ul className="mb-1 ml-[1.35rem] border-l border-line pl-1">
                  {g.rows.map((r) => <Row key={r.id} ctx={ctx} id={r.id} text={movesText(r.replies)} on={r.id === current} now={now} onPick={onPick} />)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Row({ ctx, id, text, on, now, onPick }: { ctx: Ctx; id: string; text: string; on: boolean; now: number; onPick: (id: string) => void }) {
  const p = ctx.progress[id];
  const s = lineState(p, now);
  const words = s === 'due' ? 'refresh' : s === 'learned' ? 'learned' : s === 'started' ? `${p.cleanRuns} of ${LEARNED_AFTER}` : '';
  return (
    <li>
      <button type="button" onClick={() => onPick(id)} data-line={id} aria-current={on || undefined} title={progressLabel(p, now)}
        className={cx('flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px]', on ? 'bg-accent/15 ring-1 ring-accent/50' : 'hover:bg-raised')}>
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <span className={cx('shrink-0 text-xs', s === 'due' ? 'text-warn' : s === 'learned' ? 'text-good' : 'text-muted')}>{words}</span>
      </button>
    </li>
  );
}
