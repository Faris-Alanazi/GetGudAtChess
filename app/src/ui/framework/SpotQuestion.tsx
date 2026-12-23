// The question a weak spot belongs to, with its colour dot: "● Threat?", and the shield tag "Safe?" when the move itself
// was not safe. One look for it everywhere: the Train page, Progress and the report of a game.
import { SPOTS, spotLine } from '../../eval';
import type { SpotId } from '../../contracts/types';
import { cx } from '../kit';
import { DOT } from './Framework';
import { ShieldTag } from './ShieldTag';

export function SpotQuestion({ spot, className }: { spot: SpotId; className?: string }) {
  const line = spotLine(spot);
  return (
    <span className={cx('flex items-center gap-1.5 text-xs text-muted', className)}>
      <i aria-hidden className="inline-block size-2 rounded-full" style={{ background: DOT[line.tone] }} />
      {line.name}
      {SPOTS[spot].shield && <ShieldTag tone={line.tone} />}
    </span>
  );
}
