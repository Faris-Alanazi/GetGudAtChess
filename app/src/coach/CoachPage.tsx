// The coach (/coach): one coach for everything.
// On top the lesson about the latest game that got away, then the talk about anything, then the lessons
// and talks he has had. The lesson and the questions to press need no key; with a Claude key he understands every word.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, ChevronUp, GraduationCap, History, Loader2, MessagesSquare } from 'lucide-react';
import type { GameRecord } from '../contracts/types';
import { useApp } from '../store/useApp';
import { formatDate, SPEED_WORD } from '../ui/games/GamesList';
import { Badge, Button, Card, Page, cx } from '../ui/kit';
import { coachApi, type SessionInfo } from './api';
import { habitWords, howItWent, lessonsSoFar } from './brain/next';
import { useLessons, type LessonRecord } from './brain/store';
import { lessonLink } from './lesson/address';
import { LessonCard, WITH_THE_COACH } from './LessonCard';
import type { SessionRow } from './protocol';
import { TalkCard } from './talk/TalkCard';

const FIRST = 6;
const KIND: Record<SessionRow['mode'], string> = { talk: 'You talked', lesson: 'A talk in a lesson', review: 'About a game', play: 'During a game', position: 'About a position' };

export default function CoachPage() {
  const [talk, setTalk] = useState({ id: '', working: false });
  const onTurn = useCallback(({ id, working }: { id: string; working: boolean }) => setTalk((t) => (t.id === id && t.working === working ? t : { id, working })), []);
  return (
    <Page title="Coach" subtitle="Goes through your games with you, and answers what you ask.">
      <LessonCard none={<NoLesson />} />
      <TalkCard onTurn={onTurn} />
      <Before now={talk.id} stamp={`${talk.id}:${talk.working}`} />
    </Page>
  );
}

/** No lost game is waiting: where the lessons are. */
function NoLesson() {
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><GraduationCap size={20} className="text-muted" aria-hidden /> Any game can be a lesson</h2>
      <p className="mt-1 text-sm text-muted">Open one of <Link to="/games" className="text-accent hover:underline">your games</Link> and press "{WITH_THE_COACH}".</p>
    </Card>
  );
}

type Row = { at: number; key: string } & ({ lesson: LessonRecord; game: GameRecord } | { talk: SessionRow });

/** The lessons and the talks he has had, in one list, the newest first. `now`: the talk that is still open above. */
function Before({ now, stamp }: { now: string; stamp: string }) {
  const games = useApp((s) => s.games);
  const lessons = useLessons((s) => s.lessons);
  const [talks, setTalks] = useState<SessionRow[]>([]);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { coachApi.sessions().then(setTalks).catch(() => { /* the lessons are there all the same */ }); }, [stamp]);

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const rows: Row[] = [
    ...lessons.flatMap((l) => { const game = byId.get(l.gameId); return game && l.runs.length ? [{ at: l.at, key: `l:${l.id}`, lesson: l, game }] : []; }),
    ...talks.filter((t) => t.id !== now && t.mode !== 'lesson').map((t) => ({ at: t.updatedAt, key: `t:${t.id}`, talk: t })),
  ].sort((a, b) => b.at - a.at);
  const sum = lessonsSoFar(lessons);
  if (!rows.length) return null;
  return (
    <Card title="Lessons and talks so far" icon={History}>
      {sum && (
        <p className="mb-2 text-sm text-muted tabular">
          In your lessons you found the answer yourself {sum.found} of {sum.asked} times.{sum.habit && <> What came up most: {habitWords(sum.habit)}.</>}
        </p>
      )}
      <ul className="divide-y divide-line/60">
        {(all ? rows : rows.slice(0, FIRST)).map((r) => ('lesson' in r
          ? <PastLesson key={r.key} r={r.lesson} g={r.game} />
          : <PastTalk key={r.key} r={r.talk} open={open === r.key} onOpen={() => setOpen(open === r.key ? null : r.key)} />))}
      </ul>
      {rows.length > FIRST && <Button className="mt-2" size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Button>}
    </Card>
  );
}

const ROW = '-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-raised/50';

function PastLesson({ r, g }: { r: LessonRecord; g: GameRecord }) {
  const analysis = useApp((s) => s.analyses[g.id]);
  const asked = r.runs.filter((x) => x.found);
  const found = asked.filter((x) => x.found !== 'shown').length;
  return (
    <li>
      <Link to={lessonLink(g.id)} title={r.done ? 'Do this lesson again' : 'Go on with this lesson'} className={ROW}>
        <GraduationCap size={18} className="shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{SPEED_WORD[g.speed]} against {g.opponentName}, {formatDate(g.playedAt)}</span>
          <span className="mt-0.5 block truncate text-sm text-muted">{howItWent(g, analysis)}</span>
        </span>
        {!r.done ? <Badge>Not finished</Badge> : asked.length > 0 && <Badge tone={found === asked.length ? 'good' : 'neutral'}>{found} of {asked.length} found</Badge>}
        <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

function PastTalk({ r, open, onOpen }: { r: SessionRow; open: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className={ROW} aria-expanded={open}>
        <MessagesSquare size={18} className="shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{KIND[r.mode]}, {formatDate(r.updatedAt)}</span>
          <span className="mt-0.5 block truncate text-sm text-muted">{r.summary || r.firstLine || `${r.lines} lines`}</span>
        </span>
        {open ? <ChevronUp size={16} className="shrink-0 text-muted" aria-hidden /> : <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />}
      </button>
      {open && <Words r={r} />}
    </li>
  );
}

/** What was said in a past talk. */
function Words({ r }: { r: SessionRow }) {
  const [info, setInfo] = useState<SessionInfo | null | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    coachApi.session(r.id).then((s) => { if (!gone) setInfo(s); }, () => { if (!gone) setInfo(null); });
    return () => { gone = true; };
  }, [r.id]);
  return (
    <div className="cc-fade-in mb-3 rounded-xl bg-raised/40 p-3 text-sm">
      {info === undefined ? <p className="flex items-center gap-2 text-muted"><Loader2 size={14} className="animate-spin" aria-hidden /> One moment…</p>
        : info === null ? <p className="text-muted">This talk could not be found.</p> : (
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {info.transcript.map((t) => (
              <p key={t.id} className={cx(t.role === 'owner' ? 'text-info' : t.role === 'app' ? 'text-muted' : 'text-ink')}>{t.role === 'owner' ? 'You: ' : ''}{t.text}</p>
            ))}
          </div>
        )}
      {r.gameId && <Link to={`/games/${r.gameId}`} className="mt-2 inline-block text-accent hover:underline">Open the game</Link>}
    </div>
  );
}
