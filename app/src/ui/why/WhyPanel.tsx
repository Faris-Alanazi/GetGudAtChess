// The "Why?" button (beside the hint switches) and its one or two lines (under the board), each line with the dot and
// name of the question it belongs to. Pressing a line shows its board; pressing it again, Esc or any move puts the real
// position back (until then the board stays on the real position and can be moved: view.ts). Only after a game: never on a practice page
// (src/why/guard.test.ts). `rail`: the button as a tool of the board frame's rail (ui/frame), like RailButton
// (board/BoardTools.tsx): a 52px tile, a light bulb with "Why?" under it.
import { Lightbulb } from 'lucide-react';
import { FRAMEWORK, LINE_COLOR } from '../../framework/lines';
import { cx } from '../kit';
import type { WhyState } from './useWhy';

const BASE = 'relative inline-flex shrink-0 items-center justify-center rounded-lg border px-2.5 text-sm font-semibold transition-colors';
const SIZE = { md: 'h-10', sm: 'h-9' } as const;
const OFF = 'border-line bg-raised text-muted hover:text-ink';
const ON = 'border-accent/50 bg-accent/15 text-accent';

/** The rail's tile: the look of RailButton (board/BoardTools.tsx). */
const RAIL = 'relative flex h-[52px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[10px] border transition-colors';
const RAIL_OFF = 'border-line bg-surface text-ink hover:bg-raised';
const RAIL_ON = 'border-accent/60 bg-accent/15 text-accent';

export function WhyButton({ why, size = 'md', rail = false }: { why: WhyState; size?: 'md' | 'sm'; /** a tile of the board frame's rail (size is not used then) */ rail?: boolean }) {
  return (
    <button
      type="button"
      data-why-button
      className={rail ? cx(RAIL, why.open ? RAIL_ON : RAIL_OFF) : cx(BASE, SIZE[size], why.open ? ON : OFF)}
      aria-pressed={why.open}
      title="Why? The reason for the best move, and what was wrong with the move played"
      onClick={why.toggle}
    >
      {rail ? (
        <>
          <span className="flex h-5 items-center" aria-hidden><Lightbulb size={17} /></span>
          <span className={cx('text-[10px] leading-tight', why.open ? 'text-accent' : 'text-muted')}>Why?</span>
        </>
      ) : 'Why?'}
    </button>
  );
}

/** The part of a panel these lines stand in: a line's own room makes up the rest, so its text begins where all the others do. */
export const WHY_PART = 'border-b border-line px-1 py-1.5';
const SAY = 'px-2 py-1 text-[15px] leading-snug text-muted';

export function WhyLines({ why, className }: { why: WhyState; className?: string }) {
  if (!why.open) return null;
  const body = why.problem ? <p className={SAY}>{why.problem}</p>
    : why.waiting ? <p className={SAY}>Thinking…</p>
      : !why.why ? <p className={SAY}>No move to explain here.</p>
        : why.why.lines.map((l, i) => {
          const q = FRAMEWORK.find((f) => f.id === l.q)!;
          const on = why.pick === i;
          return (
            <button
              key={i}
              type="button"
              data-why-line={i}
              aria-pressed={on}
              title={on ? 'Back to the real position (Esc)' : 'Show this on the board'}
              onClick={() => why.setPick(on ? null : i)}
              className={cx('flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-[15px] leading-snug hover:bg-raised', on && 'bg-raised ring-1 ring-accent/50')}
            >
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: LINE_COLOR[q.tone] }} />
              <span><span className="font-semibold">{q.name}</span> {l.text}</span>
            </button>
          );
        });
  return <div data-why className={cx('space-y-0.5', className)}>{body}</div>;
}
