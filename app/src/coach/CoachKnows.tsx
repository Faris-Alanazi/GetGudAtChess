// "What the coach is given to read", in the Coach card of Settings: everything he gets before he says a word, exactly as sent,
// and every message of a past talk. To read, not to change. It is read when he opens it, not before.
import { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, MessagesSquare, User, Wrench } from 'lucide-react';
import { Button, Segmented, cx } from '../ui/kit';
import { coachApi, type CoachKnowsInfo, type SessionMessages } from './api';
import type { CoachMode, SessionRow } from './protocol';
import { MODE_WORDS, TOOL_WORDS } from './toolWords';

type Part = 'you' | 'instructions' | 'tools' | 'talks';

const MODES = Object.keys(MODE_WORDS) as CoachMode[];
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const dollars = (x: number) => (x < 1 ? `${(x * 100).toFixed(x < 0.01 ? 2 : 1)} cents` : `$${x.toFixed(2)}`);

function Page({ name, text }: { name: string; text: string }) {
  const [open, setOpen] = useState(false);
  const title = text.match(/^#\s+(.+)$/m)?.[1] ?? name;
  return (
    <div className="rounded-xl border border-line/70 bg-raised/30">
      <button className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={16} className="text-muted" aria-hidden /> : <ChevronRight size={16} className="text-muted" aria-hidden />}
        <span className="font-medium">{title}</span>
        <span className="ml-auto text-xs text-muted">{name}.md</span>
      </button>
      {open && <pre className="whitespace-pre-wrap break-words px-3 pb-3 font-sans text-sm leading-relaxed">{text}</pre>}
    </div>
  );
}

function PastTalks() {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<SessionMessages | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { coachApi.sessions().then(setRows).catch((e: unknown) => setError(messageOf(e))); }, []);
  useEffect(() => {
    if (!picked) return;
    setMsgs(null);
    coachApi.sessionMessages(picked).then(setMsgs).catch((e: unknown) => setError(messageOf(e)));
  }, [picked]);
  if (error) return <p className="text-sm text-bad">{error}</p>;
  if (!rows) return <p className="text-sm text-muted">Loading…</p>;
  if (!rows.length) return <p className="text-sm text-muted">No talks yet.</p>;
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-muted">Pick a talk</span>
        <select className="min-h-11 w-full rounded-xl border border-line bg-bg px-2 text-sm" value={picked ?? ''} onChange={(e) => setPicked(e.target.value || null)}>
          <option value="">…</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {new Date(r.updatedAt).toLocaleString()} · {MODE_WORDS[r.mode ?? 'review']} · {r.lines} lines · {dollars(r.costUsd)}
            </option>
          ))}
        </select>
      </label>
      {picked && !msgs && <p className="text-sm text-muted">Loading…</p>}
      {msgs && (
        <ol className="space-y-2">
          {msgs.messages.map((m, i) => (
            <li key={i} className={cx('rounded-xl border p-3 text-sm', m.from === 'app' ? 'border-info/30 bg-info/5' : 'border-line/70 bg-raised/40')}>
              <p className="mb-1 text-xs font-semibold text-muted">{m.from === 'app' ? 'Sent to the coach' : "The coach's reply"}</p>
              {m.parts.map((p, k) => (
                <div key={k} className="mt-1">
                  {p.kind !== 'text' && (
                    <p className="text-xs text-muted">{p.kind === 'tool_call' ? 'He used a tool:' : p.kind === 'tool_result' ? 'What the tool answered:' : ''}</p>
                  )}
                  <pre className={cx('whitespace-pre-wrap break-words font-sans', p.kind !== 'text' && 'text-xs text-muted')}>{p.text}</pre>
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function CoachKnows() {
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState<Part>('you');
  const [mode, setMode] = useState<CoachMode>('talk');
  const [info, setInfo] = useState<CoachKnowsInfo | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let gone = false;
    setError('');
    coachApi.knows(mode).then((x) => { if (!gone) setInfo(x); }, (e: unknown) => { if (!gone) setError(messageOf(e)); });
    return () => { gone = true; };
  }, [open, mode]);

  const where = (
    <Segmented<CoachMode> label="Where" value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: MODE_WORDS[m] }))} />
  );

  return (
    <details className="border-t border-line/60 pt-3" onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
      <summary className="cursor-pointer text-sm">What he is given to read, and your past talks</summary>
      <p className="mt-2 text-xs text-muted">
        Exactly what he gets before he says a word, and nothing else.
        {info && <> It costs about {dollars(info.cost.first)} for the first message of a talk and {dollars(info.cost.later)} for each one after that.</>}
      </p>
      <div className="mt-3">
        <Segmented<Part>
          label="Part"
          value={part}
          onChange={setPart}
          options={[
            { value: 'you', label: 'About you', icon: User },
            { value: 'instructions', label: 'His instructions', icon: BookOpen },
            { value: 'tools', label: 'What he can do', icon: Wrench },
            { value: 'talks', label: 'Past talks', icon: MessagesSquare },
          ]}
        />
      </div>
      {error && <p className="mt-3 text-sm text-bad">{error}</p>}
      <div className="mt-3">
        {part === 'you' && (info ? (
          <>
            <p className="mb-2 text-xs text-muted">Read fresh from your saved games and training when a talk begins.</p>
            <pre className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-raised/40 p-3 font-sans text-sm leading-relaxed">{info.playerFile}</pre>
          </>
        ) : !error && <p className="text-sm text-muted">Loading…</p>)}
        {part === 'instructions' && (
          <>
            {where}
            <p className="mt-2 text-xs text-muted">These pages are files in the folder app/coach/handbook.</p>
            <div className="mt-2 space-y-2">{info?.pages.map((p) => <Page key={p.name} name={p.name} text={p.text} />)}</div>
          </>
        )}
        {part === 'tools' && (
          <>
            {where}
            <ul className="mt-3 space-y-2">
              {info?.tools.map((t) => (
                <li key={t.name} className="rounded-xl bg-raised/40 p-2.5 text-sm">
                  <p className="font-medium">{TOOL_WORDS[t.name] ?? t.name}</p>
                  <details className="mt-0.5 text-xs text-muted">
                    <summary className="cursor-pointer">What he reads about it ({t.name})</summary>
                    <p className="mt-1">{t.description}</p>
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
        {part === 'talks' && <PastTalks />}
      </div>
      {part !== 'talks' && info && (
        <Button size="sm" variant="ghost" className="mt-3" onClick={() => coachApi.knows(mode).then(setInfo).catch(() => {})}>Read it again</Button>
      )}
    </details>
  );
}
