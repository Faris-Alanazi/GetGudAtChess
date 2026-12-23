// "This week" on the Progress page: how this week or the last one went (results, what really changed, the best and the worst
// moment), and the one mission. The numbers come from eval/week.ts and eval/mission.ts. Only to look at.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight } from 'lucide-react';
import type { Book } from '../../core/openings';
import { markReason } from '../../core/marks';
import { SPOTS } from '../../eval';
import { WEEK_MIN, weekReview, weekSpan, type WeekMoment, type WeekSpeed } from '../../eval/week';
import { useApp } from '../../store/useApp';
import { formatDate } from '../games/GamesList';
import { Card, Segmented, Stat } from '../kit';
import { Changes } from './Changes';
import { MissionCard } from './MissionCard';
import { MomentBoard } from './parts';

const MODE = { rapid: 'Rapid', blitz: 'Blitz' } as const;
const pct = (v: number) => `${Math.round(v)}%`;

/** One mode in one box: how the games went, and what that did to the rating. */
function Results({ s }: { s: WeekSpeed }) {
  const { won, drawn, lost, rating } = s;
  const parts = [won ? `${won} won` : '', drawn ? `${drawn} drawn` : '', lost ? `${lost} lost` : ''].filter(Boolean).join(', ');
  const up = rating ? rating.end - rating.start : 0;
  return (
    <Stat
      label={`${MODE[s.speed]}, ${s.games} game${s.games === 1 ? '' : 's'}`}
      value={parts}
      hint={rating && (up ? `Rating ${rating.start} to ${rating.end}: ${up > 0 ? 'up' : 'down'} ${Math.abs(up)}` : `Rating still ${rating.end}`)}
    />
  );
}

/** What really changed, for the modes with enough games; one honest line when nothing did. */
function WhatChanged({ speeds, name }: { speeds: WeekSpeed[]; name: string }) {
  const looked = speeds.filter((s) => s.changed !== null);
  const real = looked.filter((s) => s.changed!.length);
  if (!looked.length) return <p className="text-sm text-muted">Too few games to compare with the weeks before. It takes {WEEK_MIN} in one mode.</p>;
  if (!real.length) {
    return (
      <p className="text-sm text-muted">
        How you play{looked.length < speeds.length ? ` ${MODE[looked[0].speed].toLowerCase()}` : ''} did not clearly change against the 8 weeks before. That is normal: one week is short.
      </p>
    );
  }
  return (
    <>
      {real.map((s) => (
        <div key={s.speed}>
          <p className="-mb-4 pr-40 text-sm font-semibold">What really changed in {MODE[s.speed].toLowerCase()}, against the 8 weeks before</p>
          <Changes items={s.changed!} now={name} />
        </div>
      ))}
    </>
  );
}

function Moment({ title, m }: { title: string; m: WeekMoment }) {
  const { game, move, kind, spot } = m;
  const mark = kind === 'brilliant' ? 'Brilliant' : kind === 'great' ? 'Great' : null;
  return (
    <Link to={`/games/${encodeURIComponent(game.id)}?ply=${move.ply}`} title="Open the game at this move" className="group flex min-w-0 gap-3 rounded-xl border border-line/60 bg-raised/40 p-3 hover:bg-raised">
      <div className="w-32 shrink-0 sm:w-40">
        {kind === 'worst' ? <MomentBoard fen={move.fenBefore} wrong={move.uci} right={move.bestUci} /> : <MomentBoard fen={move.fenBefore} right={move.uci} />}
      </div>
      <div className="min-w-0 text-sm">
        <p className="text-xs text-muted tabular">{title} · {formatDate(game.playedAt)} · {MODE[game.speed as 'rapid' | 'blitz']}</p>
        <p className="mt-0.5 font-semibold tabular">Move {move.moveNumber}, {move.san}{mark && <span className="font-normal text-muted"> ({mark})</span>}</p>
        <p className="mt-0.5 tabular">
          {kind === 'worst' ? `Your winning chance went from ${pct(move.winBefore)} to ${pct(move.winAfter)}.`
            : kind === 'found' ? 'You found the one clearly best move.'
              : markReason(move, kind)}
        </p>
        {spot && SPOTS[spot].named && <p className="text-muted">{SPOTS[spot].name}.</p>}
      </div>
      <ChevronRight size={16} className="ml-auto shrink-0 self-center text-muted group-hover:text-ink" aria-hidden />
    </Link>
  );
}

function TheWeek({ now, book }: { now: number; book: Book | null }) {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const review = (back: 0 | 1) => {
    const { from, to } = weekSpan(now, back);
    return weekReview(games, analyses, from, to, book);
  };
  // on a Monday morning this week says nothing yet: begin with the last one
  const [back, setBack] = useState<0 | 1>(() => (games.some((g) => g.playedAt >= weekSpan(now, 0).from && analyses[g.id]) ? 0 : 1));
  const r = useMemo(() => review(back), [games, analyses, now, book, back]);
  const name = back === 0 ? 'This week' : 'Last week';
  return (
    <Card
      title="How did my week go?"
      icon={CalendarDays}
      action={(
        <Segmented<0 | 1>
          label="Which week"
          value={back}
          onChange={setBack}
          options={[{ value: 0, label: 'This week' }, { value: 1, label: 'Last week' }]}
        />
      )}
    >
      {!r.speeds.length ? <p className="text-sm text-muted">No analysed blitz or rapid games {back === 0 ? 'this week yet' : 'last week'}.</p> : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">{r.speeds.map((s) => <Results key={s.speed} s={s} />)}</div>
          <WhatChanged speeds={r.speeds} name={name} />
          <div className="grid gap-3 lg:grid-cols-2">
            {r.best && <Moment title="Best moment" m={r.best} />}
            {r.worst && <Moment title="Worst moment" m={r.worst} />}
          </div>
        </div>
      )}
      {r.waiting > 0 && (
        <p className="mt-3 text-sm text-muted tabular">
          <Link to="/analyse" className="text-accent hover:underline">{r.waiting} more game{r.waiting === 1 ? '' : 's'}</Link> of this week {r.waiting === 1 ? 'is' : 'are'} not analysed yet.
        </p>
      )}
    </Card>
  );
}

export function ThisWeek({ now, book }: { now: number; book: Book | null }) {
  return (
    <>
      <TheWeek now={now} book={book} />
      <MissionCard now={now} />
    </>
  );
}
