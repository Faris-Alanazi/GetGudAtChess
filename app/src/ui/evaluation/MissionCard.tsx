// "My mission" on "This week": the one thing to watch in his real games, how it goes, and how the earlier missions went. Picked,
// counted and judged by eval/mission.ts; this file shows it, and saves a new mission the first time he sees it.
import { useEffect, useMemo } from 'react';
import { Crosshair } from 'lucide-react';
import type { Mission } from '../../contracts/types';
import { spotsWaiting } from '../../eval';
import {
  MISSION_GAMES, MISSION_HABIT, missionGoal, missionName, missionNow, missionNumber, missionReason, missionResults, soFar, type MissionResult,
} from '../../eval/mission';
import { useApp } from '../../store/useApp';
import { Badge, Card, Stat } from '../kit';
import { FoldList, FoldRow, shortDate } from './parts';

const MODE = { rapid: 'Rapid', blitz: 'Blitz' } as const;

function State({ r }: { r: MissionResult }) {
  switch (r.state) {
    case 'on': return <Badge tone="good">On track</Badge>;
    case 'met': return <Badge tone="good">Met</Badge>;
    case 'off': return <Badge tone="warn">Not there yet</Badge>;
    case 'missed': return <Badge>Not met</Badge>;
    case 'few': return <Badge>Too few games to say</Badge>;
    default: return <Badge>No games</Badge>;
  }
}

/** One mode: what to reach, his number so far, and the usual one. */
function Goal({ m, r }: { m: Mission; r: MissionResult }) {
  return (
    <Stat
      label={`${MODE[r.speed]}: ${missionGoal(m.kind, r.target)}`}
      value={r.value === null ? '–' : (
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{missionNumber(m.kind, r.value)}<State r={r} /></span>
      )}
      hint={`${r.games ? `From ${r.games} game${r.games === 1 ? '' : 's'}` : 'No games yet'}. Usual for you: ${missionNumber(m.kind, r.usual)}.`}
    />
  );
}

/** How the earlier missions went, the newest first. */
function Earlier({ over }: { over: { m: Mission; results: MissionResult[] }[] }) {
  return (
    <ul className="divide-y divide-line/60 pl-[30px]">
      {over.map(({ m, results }) => (
        <li key={m.id} className="py-2 text-sm tabular first:pt-0 last:pb-0">
          <p><span className="font-medium">{missionName(m.kind)}</span> <span className="text-xs text-muted">{shortDate(m.from)} to {shortDate(m.to - 1)}</span></p>
          {results.map((r) => (
            <p key={r.speed} className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted">
              <span>{MODE[r.speed]}: {missionGoal(m.kind, r.target)}. {r.games ? `${soFar(m.kind, r)}.` : ''}</span>
              <State r={r} />
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

export function MissionCard({ now }: { now: number }) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const missions = useApp((s) => s.missions);
  const found = useMemo(() => missionNow(missions, games, analyses, now), [missions, games, analyses, now]);
  // while saved games are counted again with new rules the numbers still move: shown, saved a moment later
  const settled = useMemo(() => spotsWaiting(games, analyses) === 0, [games, analyses]);
  useEffect(() => {
    if (found?.fresh && settled) void useApp.getState().saveMission(found.mission).catch(() => {});
  }, [found, settled]);
  const m = found?.mission;
  const results = useMemo(() => (m ? missionResults(m, games, analyses, now) : []), [m, games, analyses, now]);
  const why = useMemo(() => m && missionReason(m, games, analyses, now), [m, games, analyses, now]);
  const over = useMemo(
    () => missions.filter((x) => x.to <= now).map((x) => ({ m: x, results: missionResults(x, games, analyses, now) })),
    [missions, games, analyses, now],
  );
  const last = m && new Date(m.to - 1).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Card title="My mission" icon={Crosshair} action={last && <span className="text-right text-xs text-muted">Until {last}</span>}>
      {m ? (
        <>
          <p className="text-lg font-semibold">{missionName(m.kind)}</p>
          <p className="mb-3 text-sm text-muted tabular">{why}</p>
          <div className="grid gap-3 sm:grid-cols-2">{results.map((r) => <Goal key={r.speed} m={m} r={r} />)}</div>
          <p className="mt-3 text-sm">{MISSION_HABIT[m.kind]}</p>
          <p className="mt-1 text-xs text-muted">Your games since you got it are counted by themselves. One week is short, so luck moves these numbers too.</p>
        </>
      ) : <p className="text-sm text-muted">A mission needs {MISSION_GAMES} analysed rapid or blitz games from the last 3 months, to know your usual numbers.</p>}
      {over.length > 0 && (
        <div className="mt-3">
          <FoldList>
            <FoldRow title="Earlier missions" right={<span className="shrink-0 text-sm text-muted tabular">{over.length}</span>}><Earlier over={over} /></FoldRow>
          </FoldList>
        </div>
      )}
    </Card>
  );
}
