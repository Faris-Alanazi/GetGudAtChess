// "Where am I going?", the first card of the Progress page: one mode at a time, one big chart (his rating so far, the
// forecast with its likely range, the goal and what it needs), and under it three short facts. The numbers and the
// sentences come from eval/road.ts, so the coach says the same ones.
import { useMemo, useState } from 'react';
import { Flag } from 'lucide-react';
import type { GoalSpeed } from '../../contracts/types';
import { FORECAST } from '../../contracts/config';
import { AHEAD_MONTHS, GOAL_SPEEDS, addMonths, goalLine, goalsOf, likelyAt, noForecast, paceWords, roadFor, type Road } from '../../eval';
import { mostPlayed } from '../../eval/monthly';
import { useApp } from '../../store/useApp';
import { GoalForm } from '../goal/GoalForm';
import { MODE_NAME } from '../goal/GoalList';
import { Badge, Card, Segmented, Stat } from '../kit';
import { RoadChart } from './RoadChart';
import { longDate } from './parts';
import { hasGoalView, type View } from './roadPicture';

const KEY = 'cc-road-mode';
const remembered = (): GoalSpeed | null => {
  try {
    const v = localStorage.getItem(KEY);
    return GOAL_SPEEDS.find((s) => s === v) ?? null;
  } catch {
    return null;
  }
};

/** One word for how it stands with the goal. */
function State({ road }: { road: Road }) {
  switch (road.fc.verdict) {
    case 'there': return <Badge tone="good">Reached</Badge>;
    case 'fast_enough': return <Badge tone="good">On the way</Badge>;
    case 'too_slow': return <Badge tone="warn">Behind</Badge>;
    default: return <Badge>Too early to say</Badge>;
  }
}

/** Now, then where that leads, then what the goal asks: each number once. */
function Facts({ road, onEdit }: { road: Road; onEdit: () => void }) {
  const { current, goal, fc, now, speed } = road;
  const soon = fc.enough ? likelyAt(road, addMonths(now, AHEAD_MONTHS)) : null;
  const over = !!goal && goal.date <= now && fc.verdict !== 'there';
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <Stat label="Now" value={current ?? '–'} hint={fc.enough ? `Your pace: ${paceWords(fc)}` : null} />
      <Stat
        label={`In ${AHEAD_MONTHS} months${soon ? ', at this pace' : ''}`}
        value={soon ? `about ${soon.about}` : '–'}
        hint={soon ? `Likely between ${soon.low} and ${soon.high}` : noForecast(road)}
      />
      <Stat
        label={goal ? `Goal, by ${longDate(goal.date)}` : 'Goal'}
        value={goal ? <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{goal.rating}{!over && <State road={road} />}</span> : 'None yet'}
        hint={(
          <>
            {goalLine(road, now)}{' '}
            <button type="button" onClick={onEdit} className="whitespace-nowrap text-accent hover:underline" aria-label={`${goal ? 'Change' : 'Set'} your ${speed} goal`}>
              {goal ? 'Change goal' : 'Set a goal'}
            </button>
          </>
        )}
      />
    </div>
  );
}

/** The goal form opens under the facts, often below the edge of the window: show all of it. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

export function WhereAmIGoing({ now }: { now: number }) {
  const games = useApp((s) => s.games);
  const settings = useApp((s) => s.settings);
  const [mode, setMode] = useState<GoalSpeed>(() => remembered() ?? mostPlayed(games));
  const [wanted, setView] = useState<View>('near');
  const [edit, setEdit] = useState(false);
  const roads = useMemo(() => {
    const goals = goalsOf(settings);
    return GOAL_SPEEDS.map((speed) => roadFor(games, goals, speed, now));
  }, [games, settings, now]);
  const road = roads.find((r) => r.speed === mode)!;
  const view = hasGoalView(road) ? wanted : 'near';
  const choose = (m: GoalSpeed) => {
    setMode(m);
    setEdit(false);
    try {
      localStorage.setItem(KEY, m);
    } catch {
      /* only not remembered */
    }
  };
  return (
    <Card
      title="Where am I going?"
      icon={Flag}
      action={(
        <Segmented<GoalSpeed>
          label="Game speed"
          value={mode}
          onChange={choose}
          options={roads.map((r) => ({ value: r.speed, label: `${MODE_NAME[r.speed]} ${r.current ?? '–'}` }))}
        />
      )}
    >
      {road.current === null && !road.goal ? <p className="text-sm text-muted">{noForecast(road)}</p> : (
        <RoadChart road={road} view={view} />
      )}
      {hasGoalView(road) && (
        <div className="mt-1 flex justify-end">
          <Segmented<View>
            small
            label="How far to look"
            value={view}
            onChange={setView}
            options={[{ value: 'near', label: `Next ${AHEAD_MONTHS} months` }, { value: 'goal', label: 'Until the goal' }]}
          />
        </div>
      )}
      <Facts road={road} onEdit={() => setEdit(!edit)} />
      {edit && (
        <section ref={intoView} className="mt-3 max-w-md scroll-mb-4 rounded-xl border border-line/60 bg-raised/40 p-3 sm:ml-auto" aria-label={`${MODE_NAME[mode]} goal`}>
          <h3 className="mb-2 text-sm font-medium">Your {mode} goal</h3>
          <GoalForm key={mode} speed={mode} onDone={() => setEdit(false)} />
        </section>
      )}
      {road.fc.enough && (
        <p className="mt-3 text-xs text-muted">
          Likely means 8 times in 10. The forecast comes from your {road.fc.games} {mode} games of the last {FORECAST.windowDays / 7} weeks. A good or bad run can be luck, so it counts only in part.
        </p>
      )}
    </Card>
  );
}
