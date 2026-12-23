// What a training shows of today's 30 minutes. DayLine: how much of the day is done, a thin line at the top of every
// training. DayNext: the gold button at the end of a part, on to the next one; on a page it has "Stop for now" beside it,
// and after the last part the seven days. A training he picked himself keeps its own buttons (`or`); its minutes count all
// the same.
import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { DAY_MS, dayNow, type DayPart } from '../../../trainer/day';
import { useDays } from '../../../trainer/days';
import { PANEL_GOLD } from '../../frame/SidePanel';
import { Button, cx } from '../../kit';
import { useEnter } from '../../kit/keys';
import { Week } from './DayCard';
import { readDay, useDay } from './useDay';
import { countWords, isDayLink } from './words';

export function DayLine({ className }: { className?: string }) {
  const ms = useDays((s) => s.days[dayNow(s.days, Date.now())]?.ms ?? 0);
  useEffect(readDay, []);
  return (
    <div className={cx('flex items-center gap-2', className)} data-day-line>
      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-raised">
        <span className="block h-full rounded-full bg-good transition-[width] duration-500" style={{ width: `${Math.min(100, (ms / DAY_MS) * 100)}%` }} />
      </span>
      <span className="shrink-0 text-xs text-muted tabular">{countWords(ms)} today</span>
    </div>
  );
}

export function DayNext({ part, finished = false, panel = false, or = null }: {
  /** The part this page is. */
  part: DayPart;
  /** He went through it to its end: that is kept, also when he picked it himself. Without it he stopped half-way, and it goes on. */
  finished?: boolean;
  /** For the bar of buttons in the panel beside a board; else a button of a page. */
  panel?: boolean;
  /** What stands here when the training was not begun from today's 30 minutes. */
  or?: ReactNode;
}) {
  const ofDay = isDayLink(useLocation().search);
  const go = useNavigate();
  const day = useDay();
  // before it is drawn: the button never says "go on" for a part that is over
  useLayoutEffect(() => { if (finished) useDays.getState().finish(part); }, [finished, part]);
  const press = () => go(day.next?.to ?? '/');
  useEnter(ofDay && !day.loading ? press : null);
  if (!ofDay) return or;
  if (day.loading) return null;
  const words = day.goAfter(part);
  const Icon = words ? ArrowRight : Check;
  if (panel) return <button type="button" className={PANEL_GOLD} onClick={press} title="Enter or the space bar" data-gold data-day-next><Icon size={16} aria-hidden /> {words ?? 'Done for today'}</button>;
  return (
    <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={Icon} onClick={press} title="Enter or the space bar" data-gold data-day-next>{words ?? 'Done for today'}</Button>
        {words && <Button onClick={() => go('/')} title="The day waits for you on the Train page">Stop for now</Button>}
      </div>
      {!words && <Week days={day.week} />}
    </div>
  );
}
