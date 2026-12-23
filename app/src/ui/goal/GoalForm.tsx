// Setting or changing the rating goal of one mode: a rating and a date. Used on Progress, in Settings and in the welcome steps.
import { useMemo, useState } from 'react';
import type { GoalSpeed } from '../../contracts/types';
import { goalsOf, isGoal, startGoal, suggestGoal, withGoal } from '../../eval';
import { useApp } from '../../store/useApp';
import { Button, Modal } from '../kit';
import { RATING_MAX, RATING_MIN, dateInput, readGoal } from './fields';

const FIELD = 'min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm outline-none focus:border-info';

function oneYearOn(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()).getTime();
}

/**
 * The two fields and their buttons. A new goal starts today, from today's rating in that mode, and is offered filled in;
 * a goal that is changed keeps the day and the rating it started from.
 */
export function GoalForm({ speed, onDone, gold = false }: { speed: GoalSpeed; onDone?: () => void; gold?: boolean }) {
  const games = useApp((s) => s.games);
  const settings = useApp((s) => s.settings);
  const saveSettings = useApp((s) => s.saveSettings);
  const goals = goalsOf(settings);
  const saved = goals[speed];
  const had = isGoal(saved) ? saved : null;
  const now = useMemo(() => Date.now(), []);
  const offer = useMemo(() => suggestGoal(games, speed, now), [games, speed, now]);
  const [rating, setRating] = useState(String(had?.rating ?? offer?.rating ?? ''));
  const [date, setDate] = useState(dateInput(had?.date ?? offer?.date ?? oneYearOn(now)));
  const [ask, setAsk] = useState(false);
  const typed = readGoal(rating, date, now);
  const same = !!had && !!typed && typed.rating === had.rating && dateInput(typed.date) === dateInput(had.date);

  const save = () => {
    if (!typed) return;
    const goal = had ? { ...had, ...typed } : startGoal(games, speed, typed, Date.now());
    void saveSettings({ goals: withGoal(goals, speed, goal) }).then(() => onDone?.());
  };
  // noValidate: the browser would refuse every rating that is no step of 50 ("The two nearest valid values are 500 and 550");
  // the steps are only for the little arrows, and readGoal says itself what a goal needs
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0">
          <span className="mb-1 block text-xs text-muted">Rating to reach</span>
          <input
            type="number"
            inputMode="numeric"
            min={RATING_MIN}
            max={RATING_MAX}
            step={50}
            value={rating}
            placeholder="1200"
            onChange={(e) => setRating(e.target.value)}
            className={FIELD}
          />
        </label>
        <label className="min-w-0">
          <span className="mb-1 block text-xs text-muted">By this date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${FIELD} [color-scheme:dark]`} />
        </label>
      </div>
      {!typed && rating.trim() !== '' && (
        <p className="text-xs text-muted" aria-live="polite">A goal needs a rating from {RATING_MIN} to {RATING_MAX} and a date that is still to come.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant={gold ? 'primary' : 'secondary'} disabled={!typed || same}>{had ? 'Save' : 'Set goal'}</Button>
        {onDone && <Button size="sm" variant="ghost" onClick={onDone}>Cancel</Button>}
        {had && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setAsk(true)}>Remove goal</Button>}
      </div>
      <Modal
        open={ask}
        onClose={() => setAsk(false)}
        title={`Remove your ${speed} goal?`}
        actions={
          <>
            <Button onClick={() => setAsk(false)}>Keep it</Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsk(false);
                void saveSettings({ goals: withGoal(goals, speed, null) }).then(() => onDone?.());
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        Your games and your training stay. A new goal starts from the rating you have on the day you set it.
      </Modal>
    </form>
  );
}
