// The legend of the "Board vision" switch on the Play page: what the marks on the board mean, only those of this move.
import { LOOK_DOT } from '../../../simple/looks';
import { cx } from '../../kit';
import type { LegendItem } from './marks';

/** The dashed red ring of the board (Safe?), as a dot: the same mark as in the Colours list. */
const RING_STYLE = { borderColor: LOOK_DOT.ring, borderStyle: 'dashed' } as const;
const CHANGE_TONE: Record<LegendItem['tone'], string> = { red: 'bg-bad', blue: 'bg-info' };

/**
 * The legend under the board on the Play page (marks.ts changeLegend): only the marks of this move. An arrow is a bar, a
 * piece that can be taken a square (right after my move, mine a dashed red ring), a piece that lost its protector a small
 * round "!" in the colours of the board's own sign.
 */
export function ChangeLegend({ items }: { items: LegendItem[] }) {
  if (!items.length) return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
      {items.map((it) => (
        <span key={`${it.mark}-${it.tone}`} className="inline-flex items-center gap-1">
          {it.mark === 'badge' ? (
            <i className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-bold not-italic text-white" style={{ background: LOOK_DOT[it.tone] }} aria-hidden>!</i>
          ) : it.mark === 'ring' ? (
            <i className="inline-block h-3 w-3 rounded-full border-2" style={RING_STYLE} aria-hidden />
          ) : (
            <i className={cx('inline-block', it.mark === 'arrow' ? 'h-1 w-3 rounded-full' : 'h-2.5 w-2.5 rounded-sm', CHANGE_TONE[it.tone])} aria-hidden />
          )}
          {it.text}
        </span>
      ))}
    </p>
  );
}
