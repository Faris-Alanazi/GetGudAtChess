// The details of a game added by hand, on both ways of adding one (paste the moves, play them on a board): your side and
// the result (required), the opponent, the date, where it was played and the speed. ui/games/add/manualGame.ts fills
// them in from the game where it can (draftFor); what the player chooses or types stays.
import { useCallback, useMemo, useState } from 'react';
import type { Color, Result, Speed } from '../../../contracts/types';
import { Segmented, cx } from '../../kit';
import {
  RESULT_CHOICES, SPEED_CHOICES, VENUES, dateOf, draftFor, type DetailsDraft, type DraftField, type GameFacts, type Venue,
} from './manualGame';

const SIDES: { value: Color; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];

/** The form's state: what the player chose or typed, the rest filled in from the game (`facts`). */
export function useDetails(facts: GameFacts, username: string) {
  const [raw, setRaw] = useState<DetailsDraft>(() => ({ side: null, result: null, opponent: '', date: dateOf(Date.now()), venue: null, speed: 'rapid' }));
  const [typed, setTyped] = useState<DraftField[]>([]);
  const draft = useMemo(() => draftFor(raw, typed, facts, username), [raw, typed, facts, username]);
  const set = useCallback(<K extends DraftField>(field: K, v: DetailsDraft[K]) => {
    setRaw((d) => ({ ...d, [field]: v }));
    setTyped((t) => (t.includes(field) ? t : [...t, field]));
  }, []);
  return { draft, set };
}

const LABEL = 'mb-1.5 block text-sm text-muted';
const INPUT = 'min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm';

export function GameDetails({ value, onChange, className }: {
  value: DetailsDraft;
  onChange: <K extends DraftField>(field: K, v: DetailsDraft[K]) => void;
  className?: string;
}) {
  return (
    <div className={cx('space-y-4', className)} data-details>
      <div>
        <span className={LABEL}>You played <b className="text-ink">(required)</b></span>
        <Segmented<Color | ''> label="You played" options={SIDES} value={value.side ?? ''} onChange={(v) => v && onChange('side', v)} />
      </div>
      <div>
        <span className={LABEL}>Result <b className="text-ink">(required)</b></span>
        <Segmented<Result | ''> label="Result" options={RESULT_CHOICES} value={value.result ?? ''} onChange={(v) => v && onChange('result', v)} />
      </div>
      <label className="block">
        <span className={LABEL}>Opponent (not required)</span>
        <input
          type="text" value={value.opponent} maxLength={60} placeholder="Their name"
          onChange={(e) => onChange('opponent', e.target.value)} className={INPUT} data-opponent
        />
      </label>
      <label className="block">
        <span className={LABEL}>Date</span>
        <input
          type="date" value={value.date} required
          onChange={(e) => e.target.value && onChange('date', e.target.value)} className={cx(INPUT, 'sm:w-48')} data-date
        />
      </label>
      <div>
        <span className={LABEL}>Where (not required)</span>
        <Segmented<Venue | ''> label="Where" options={VENUES} value={value.venue ?? ''} onChange={(v) => v && onChange('venue', v)} />
      </div>
      <div>
        <span className={LABEL}>Speed</span>
        <Segmented<Speed> label="Speed" options={SPEED_CHOICES} value={value.speed} onChange={(v) => onChange('speed', v)} />
      </div>
    </div>
  );
}
