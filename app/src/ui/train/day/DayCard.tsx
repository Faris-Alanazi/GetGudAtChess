// "Today's 30 minutes" on the Train page: how far he is, the parts of the day as one bar (each as wide as its minutes,
// green when it is done, ringed in gold when it is next), the last seven days, and the one gold button that goes on.
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, Check } from 'lucide-react';
import { useDays } from '../../../trainer/days';
import { Button, Card, cx } from '../../kit';
import type { Day } from './useDay';
import { DAY_TITLE, minutesWords, weekday, type BarPart } from './words';

/** The last seven days, today last: a green dot for a day he did it, a gold ring while today is still open. */
export function Week({ days }: { days: Day['week'] }) {
  return (
    <ol className="flex gap-1.5" aria-label="The last seven days" data-week>
      {days.map((d, i) => {
        const today = i === days.length - 1;
        const name = new Date(`${d.day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
        return (
          <li key={d.day} className="flex w-6 flex-col items-center gap-1.5" title={`${today ? 'Today' : name}: ${d.done ? 'done' : today ? 'still open' : 'not done'}`}>
            <span className={cx('text-xs', today ? 'font-semibold text-ink' : 'text-muted')}>{weekday(d.day)}</span>
            <span className={cx('h-3.5 w-3.5 rounded-full border', d.done ? 'border-good bg-good' : today ? 'border-accent bg-accent/15' : 'border-line bg-raised')} />
          </li>
        );
      })}
    </ol>
  );
}

/** One piece of the bar; what is trained of it is green. The next one has a gold ring, as today's dot has: gold inside would look done. */
function Piece({ p }: { p: BarPart }) {
  return (
    <span className={cx('block h-3 overflow-hidden rounded-full', p.state === 'done' ? 'bg-good' : p.state === 'next' ? 'border border-accent bg-accent/15' : 'bg-raised')}>
      {p.state !== 'done' && p.share > 0 && <span className="block h-full bg-good" style={{ width: `${100 * p.share}%` }} />}
    </span>
  );
}

function Bar({ parts }: { parts: BarPart[] }) {
  const name = (p: BarPart) => (
    <span className={cx('flex items-center gap-1 whitespace-nowrap pr-2 text-sm', p.state === 'next' ? 'font-semibold text-accent' : p.state === 'done' ? 'text-good' : '')}>
      {p.state === 'done' && <Check size={14} className="shrink-0" aria-hidden />}{p.name}
    </span>
  );
  return (
    <div data-day-bar>
      {/* as wide as its minutes, but never narrower than its name */}
      <ol className="hidden gap-1.5 md:grid" style={{ gridTemplateColumns: parts.map((p) => `minmax(max-content, ${p.ms}fr)`).join(' ') }}>
        {parts.map((p) => (
          <li key={p.key} className="space-y-1" data-part={p.key} data-state={p.state}>
            <Piece p={p} />
            {name(p)}
            <span className="block text-xs text-muted tabular">{minutesWords(p.minutes)}</span>
          </li>
        ))}
      </ol>
      {/* on a phone the names stand under the bar */}
      <div className="md:hidden">
        <div className="flex gap-1">{parts.map((p) => <span key={p.key} className="min-w-1.5" style={{ flex: `${p.ms} 1 0` }}><Piece p={p} /></span>)}</div>
        <ol className="mt-3 space-y-1">
          {parts.map((p) => <li key={p.key} className="flex items-center justify-between gap-3">{name(p)}<span className="text-xs text-muted tabular">{minutesWords(p.minutes)}</span></li>)}
        </ol>
      </div>
    </div>
  );
}

export function DayCard({ day }: { day: Day }) {
  const go = useNavigate();
  const { next } = day;
  const [n, ...rest] = day.count.split(' ');
  // while his day is still being read the card has its size already, and what it says comes in one go
  const shown = day.loading ? 'invisible' : 'cc-fade-in';
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3" data-day={day.loading ? 'loading' : day.done ? 'done' : 'open'}>
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarCheck size={20} className="text-muted" aria-hidden /> {DAY_TITLE}</h2>
          <p className={cx(shown, 'mt-1 text-sm text-muted tabular')} data-count><b className="text-2xl font-semibold text-ink">{n}</b> {rest.join(' ')}</p>
        </div>
        <div className={shown}><Week days={day.week} /></div>
      </div>
      <div className={cx(shown, 'mt-4')}><Bar parts={day.parts} /></div>
      <div className={cx(shown, 'mt-5 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2')}>
        {next && day.go && <Button variant="primary" className="min-w-36" disabled={day.loading} onClick={() => go(next.to)} data-start="day">{day.go}</Button>}
        <p className={cx('text-sm', next ? 'text-muted' : 'flex items-center gap-1.5 font-semibold text-good')}>
          {!next && <Check size={16} aria-hidden />}{day.then}
          {next && next.part !== 'mix' && (
            <button type="button" className="ml-2 underline decoration-line underline-offset-4 hover:text-ink" onClick={() => useDays.getState().skip(next.part)} title="Its minutes go to the mixed questions" data-skip>Skip it today</button>
          )}
        </p>
      </div>
    </Card>
  );
}
