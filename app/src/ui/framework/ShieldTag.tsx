// The shield tag "Safe?" on a costly move that was not safe itself: on a weak spot, the lesson of the Game report and
// the summary of a game with the coach. It sits next to the question the move belongs to (Threat? for every weak spot), in its colour.
// Safe? is never a question of its own: it is the line that ends every step (src/framework/lines.ts).
import { ShieldAlert } from 'lucide-react';
import { LINE_COLOR, SAFE_NAME, SAFE_QUESTION, SAFE_WHY, type LineTone } from '../../framework/lines';
import { cx } from '../kit';

const TITLE = `This move was not safe. ${SAFE_QUESTION}\n${SAFE_WHY}`;

/** "Safe?" with a shield, in the colour of its question. `count`: how many moves, shown as "×2" from two on. */
export function ShieldTag({ tone = 'red', count, className }: { tone?: LineTone; count?: number; className?: string }) {
  return (
    <span
      title={TITLE}
      aria-label={`${SAFE_NAME} This move was not safe`}
      className={cx('inline-flex shrink-0 items-center gap-0.5 text-xs font-medium whitespace-nowrap', className)}
      style={{ color: LINE_COLOR[tone] }}
    >
      <ShieldAlert size={12} aria-hidden />
      {SAFE_NAME}
      {count !== undefined && count > 1 && <span className="tabular">×{count}</span>}
    </span>
  );
}
