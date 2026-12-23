// Board vision in "Is my training working?": the five levels with his own marked, and the three looks in numbers. Only to
// look at: he trains it on the Train page.
import { LOOK_NAMES, LOOK_ORDER, VISION_LEVELS, type VisionLevel } from '../../eval';
import { Stat, cx } from '../kit';

/** The five levels in a row, his level marked. */
function Steps({ level, passed }: { level: number; passed: number }) {
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label="Board vision levels">
      {VISION_LEVELS.map((l) => {
        const done = l.n <= passed;
        const now = l.n === level && !done;
        return (
          <li
            key={l.n}
            className={cx('rounded-lg border px-1.5 py-2 text-center text-xs',
              done ? 'border-good/40 bg-good/10 text-good' : now ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-muted')}
            aria-current={now ? 'step' : undefined}
          >
            <span className="block font-semibold tabular">{l.n}</span>
            <span className="block truncate">{l.name}</span>
          </li>
        );
      })}
    </ol>
  );
}

const right = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`);

export function VisionNumbers({ level }: { level: VisionLevel }) {
  return (
    <>
      <Steps level={level.level} passed={level.passed} />
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {LOOK_ORDER.map((l) => (
          <Stat
            key={l}
            label={`${LOOK_NAMES[l].n}. ${LOOK_NAMES[l].short}`}
            value={right(level.stats[l].right)}
            hint={`right, from ${level.stats[l].answers} answer${level.stats[l].answers === 1 ? '' : 's'}`}
          />
        ))}
        <Stat label="All three looks" value={level.scan.seconds === null ? '–' : `${level.scan.seconds.toFixed(1)} s`} hint="a move, typical" />
      </div>
      {level.needs.map((n) => <p key={n} className="mt-3 text-sm text-muted">For the next level: {n.charAt(0).toLowerCase() + n.slice(1)}</p>)}
    </>
  );
}
