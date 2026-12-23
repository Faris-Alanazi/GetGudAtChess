// The second line of the panel's top bar in a rush: the clock, how many he solved, and his wrong answers. The clock runs
// while he thinks and stands still while an answer is on the board (clock.ts); this part only shows it, tells the
// session when the time is over, and sounds once when 20 seconds are left.
import { useEffect, useRef, useState } from 'react';
import { Pause, Timer } from 'lucide-react';
import { RUSH } from '../../rush/themes';
import { playSound } from '../board/sounds';
import { cx } from '../kit';
import { clockText, isOut, leftAt, type Clock } from './clock';

const LOW_MS = 20_000;

export function RushHead({ clock, score, strikes, onTimeUp }: { clock: Clock; score: number; strikes: number; onTimeUp: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const warned = useRef(false);
  const timeUp = useRef(onTimeUp);
  timeUp.current = onTimeUp;
  const still = clock.since === null;
  useEffect(() => {
    setNow(Date.now());
    if (clock.since === null || clock.limit === null) return;
    const t = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (!warned.current && leftAt(clock, n)! <= LOW_MS) {
        warned.current = true;
        playSound('low');
      }
      if (isOut(clock, n)) timeUp.current();
    }, 200);
    return () => window.clearInterval(t);
  }, [clock]);
  const left = leftAt(clock, now);
  return (
    <div className="mt-1 flex min-h-7 items-center gap-x-4" data-rush-head>
      {left !== null && (
        <span className={cx('flex items-center gap-1.5 text-xl font-semibold tabular', still ? 'text-muted' : left <= LOW_MS && 'text-bad')}
          title={still ? 'The clock waits while you read' : undefined} data-clock={still ? 'still' : 'running'}>
          {still ? <Pause size={18} aria-label="The clock waits" /> : <Timer size={18} className="text-muted" aria-hidden />} {clockText(left)}
        </span>
      )}
      <span className="flex items-baseline gap-1.5">
        <span className="text-xs text-muted">Solved</span>
        <span className="text-xl font-semibold tabular">{score}</span>
      </span>
      <span className="ml-auto flex items-center gap-1.5" role="img" aria-label={`${strikes} of ${RUSH.strikes} wrong answers`} title={`Wrong answers: ${strikes} of ${RUSH.strikes}`}>
        {Array.from({ length: RUSH.strikes }, (_, i) => (
          <span key={i} className={cx('h-3.5 w-3.5 rounded-full border', i < strikes ? 'border-bad bg-bad' : 'border-line bg-raised')} />
        ))}
      </span>
    </div>
  );
}
