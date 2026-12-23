// The goals of the three modes as a short list: each can be set, changed and removed. Used in Settings and in the welcome steps.
import { useState } from 'react';
import type { GoalSpeed } from '../../contracts/types';
import { GOAL_SPEEDS, currentRating, goalsOf, isGoal, withStart } from '../../eval';
import { useApp } from '../../store/useApp';
import { Button } from '../kit';
import { GoalForm } from './GoalForm';

export const MODE_NAME: Record<GoalSpeed, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' };
const longDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** `open`: the mode whose fields are open at the start. `gold`: its button is the screen's main one. */
export function GoalList({ open = null, gold = false }: { open?: GoalSpeed | null; gold?: boolean }) {
  const games = useApp((s) => s.games);
  const settings = useApp((s) => s.settings);
  const goals = goalsOf(settings);
  const [editing, setEditing] = useState<GoalSpeed | null>(open);
  return (
    <ul className="divide-y divide-line/60">
      {GOAL_SPEEDS.map((speed) => {
        const saved = goals[speed];
        const goal = isGoal(saved) ? withStart(saved, games, speed) : null;
        const now = currentRating(games, speed);
        return (
          <li key={speed} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{MODE_NAME[speed]}</p>
                <p className="text-xs text-muted tabular">
                  {goal
                    ? `${goal.rating} by ${longDate(goal.date)}. Started ${longDate(goal.start)}${goal.from ? ` from ${goal.from}` : ''}.`
                    : `No goal.${now ? ` You are at ${now} now.` : ''}`}
                </p>
              </div>
              {editing !== speed && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(speed)} aria-label={`${goal ? 'Change' : 'Set'} your ${speed} goal`}>
                  {goal ? 'Change' : 'Set a goal'}
                </Button>
              )}
            </div>
            {editing === speed && <div className="mt-3"><GoalForm speed={speed} gold={gold} onDone={() => setEditing(null)} /></div>}
          </li>
        );
      })}
    </ul>
  );
}
