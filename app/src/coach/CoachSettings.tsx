// The Coach card of Settings: how he talks, his voice, Claude and what it may cost. What he was stopped at and what he is given to
// read stand folded up below. One coach, so one of everything: these hold in a lesson, in a game and wherever he can be asked.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, GraduationCap, Play, ShieldAlert, Square, XCircle } from 'lucide-react';
import { useApp } from '../store/useApp';
import { Button, Card, Segmented, Toggle, cx } from '../ui/kit';
import { INCIDENT_WORDS, coachApi, type IncidentRow, type VoiceRow } from './api';
import { isStyle, STYLES } from './brain/talk';
import CoachKnows from './CoachKnows';
import { effortName, effortWords, modelWords } from './models';
import { useCoachStatus } from './status';

/** Incidents in the last 7 days above this: the player is warned not to rely on the coach. */
const WARN_INCIDENTS_7D = 10;

type KeyName = 'ANTHROPIC_API_KEY' | 'ELEVENLABS_API_KEY' | 'LICHESS_TOKEN';
export type KeysSet = { anthropicKey: boolean; elevenLabsKey: boolean; lichessKey: boolean };

/** One key: "Key set" or "No key", and a field to set or replace it. The page never sees a saved key. */
export function KeyRow({ name, label, set, onSaved }: { name: KeyName; label: string; set: boolean; onSaved: (s: KeysSet) => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function saveKey() {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch('/api/coach/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-coach-client': '1' },
        body: JSON.stringify({ name, value }),
      });
      const j = (await r.json()) as { anthropicKey?: boolean; elevenLabsKey?: boolean; lichessKey?: boolean; error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      onSaved({ anthropicKey: !!j.anthropicKey, elevenLabsKey: !!j.elevenLabsKey, lichessKey: !!j.lichessKey });
      setMsg('Saved.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setValue('');
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-36 shrink-0 text-sm">{label}</span>
      <span className={cx('flex w-24 shrink-0 items-center gap-1 text-xs', set ? 'text-good' : 'text-muted')}>
        {set ? <CheckCircle2 size={14} aria-hidden /> : <XCircle size={14} aria-hidden />}
        {set ? 'Key set' : 'No key'}
      </span>
      <input
        type="password"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={set ? 'Replace the key' : 'Paste the key'}
        aria-label={`${label} key`}
        autoComplete="off"
        spellCheck={false}
        className="min-h-9 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm outline-none focus:border-info"
      />
      <Button size="sm" onClick={() => void saveKey()} disabled={busy || value.trim().length < 16}>Save</Button>
      {msg && <span className="w-full text-xs text-muted" aria-live="polite">{msg}</span>}
    </div>
  );
}

export default function CoachSettings() {
  const settings = useApp((s) => s.settings);
  const save = useApp((s) => s.saveSettings);
  const status = useCoachStatus((s) => s.status);
  const [voices, setVoices] = useState<VoiceRow[] | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [cap, setCap] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  // read again each time the card opens: a new key in the Keys card opens it afresh
  useEffect(() => {
    void useCoachStatus.getState().load();
    coachApi.incidents().then(setIncidents).catch(() => {});
    return () => audio.current?.pause();
  }, []);

  const ears = !!status?.elevenLabsKey;
  useEffect(() => {
    if (ears && !voices) coachApi.voices().then(setVoices).catch((e: unknown) => setVoiceError(e instanceof Error ? e.message : String(e)));
  }, [ears, voices]);

  async function update(p: Record<string, unknown>) {
    try {
      useCoachStatus.getState().set(await coachApi.saveSettings(p));
    } catch {
      /* the old value stays */
    }
  }

  function play(v: VoiceRow) {
    audio.current?.pause();
    if (playing === v.id || !v.sampleUrl) return setPlaying(null);
    const a = new Audio(v.sampleUrl);
    audio.current = a;
    a.onended = () => setPlaying(null);
    void a.play().catch(() => setPlaying(null));
    setPlaying(v.id);
  }

  const bySession = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of incidents) m.set(i.sessionId, (m.get(i.sessionId) ?? 0) + 1);
    return m;
  }, [incidents]);
  const [now] = useState(() => Date.now());
  const recent = incidents.filter((i) => now - i.at < 7 * 24 * 3600_000).length;

  const style = STYLES.find((x) => x.id === (isStyle(settings.coachStyle) ? settings.coachStyle : 'straight'))!;
  const own = settings.coachVoice !== 'chosen' || !ears;
  const claude = settings.coachAi !== false;

  return (
    <div id="coach">
      <Card title="Coach" icon={GraduationCap}>
        {status === undefined ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : (
          <div className="space-y-5">
            <Row title="How he talks">
              <Segmented label="How the coach talks" value={style.id} onChange={(v) => void save({ coachStyle: v })} options={STYLES.map((x) => ({ value: x.id, label: x.name, title: x.what }))} />
              <p className="mt-1.5 text-sm text-muted">{style.what}</p>
            </Row>

            <Row title="His voice">
              <Toggle checked={!!settings.coachAloud} onChange={(v) => void save({ coachAloud: v })} label="Read his words aloud" help="When you talk to him with the microphone, he always answers aloud." />
              {voiceError && <p className="text-sm text-bad">{voiceError}</p>}
              {voices ? (
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Voice">
                  <Choice on={own} onPick={() => void save({ coachVoice: 'own' })}>Your computer's (free)</Choice>
                  {voices.map((v) => (
                    <Choice key={v.id} on={!own && status?.voiceId === v.id} title={v.description || undefined} onPick={() => { void update({ voiceId: v.id, voiceName: v.name }); void save({ coachVoice: 'chosen' }); }}
                      before={<Button size="sm" variant="ghost" icon={playing === v.id ? Square : Play} disabled={!v.sampleUrl} onClick={() => play(v)} aria-label={`Play a sample of ${v.name}`} />}>
                      {v.name}
                    </Choice>
                  ))}
                </div>
              ) : !ears && (
                <p className="text-sm text-muted">He uses the voice of your computer. To talk to him with the microphone, and for better voices, add an ElevenLabs key: <Keys />.</p>
              )}
            </Row>

            <Row title="Claude">
              {!status?.anthropicKey ? (
                <p className="text-sm text-muted">
                  {status === null ? 'The app\'s own server did not answer. Is it still running?' : <>Without a key he works by his own rules. With one he understands anything you say: <Keys />.</>}
                </p>
              ) : (
                <>
                  <Toggle checked={claude} onChange={(v) => void save({ coachAi: v })} label="He may use Claude" help="Then he understands anything you say. Off: he works by his own rules, for free." />
                  {claude && (
                    <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3 text-sm">
                      <label className="min-w-64 flex-1">
                        <span className="mb-1 block text-xs text-muted">Model</span>
                        <select className="min-h-11 w-full rounded-xl border border-line bg-bg px-2 text-sm" value={status.models.chat} onChange={(e) => void update({ chatModel: e.target.value })}>
                          {status.modelChoices.chat.map((m) => <option key={m} value={m}>{modelWords(m)}</option>)}
                        </select>
                      </label>
                      <label>
                        <span className="mb-1 block text-xs text-muted">Most he may spend in a day, in dollars</span>
                        <span className="flex items-center gap-3">
                          <input
                            type="number" min={0.1} max={50} step={0.5} value={cap ?? status.dailyCapUsd}
                            onChange={(e) => setCap(e.target.value)}
                            onBlur={() => { const n = Number(cap); if (cap !== null && n >= 0.1 && n <= 50) void update({ dailyCapUsd: n }); setCap(null); }}
                            className="min-h-11 w-24 rounded-xl border border-line bg-bg px-3 text-sm"
                          />
                          <span className="text-muted tabular">Today: ${status.spentTodayUsd.toFixed(2)}</span>
                        </span>
                      </label>
                      <div className="w-full">
                        <span className="mb-1 block text-xs text-muted">Effort: how long he thinks before he answers</span>
                        <Segmented label="Effort" className="max-sm:[&>button]:px-2" value={status.effort} onChange={(v) => void update({ effort: v })} options={status.effortChoices.map((e) => ({ value: e, label: effortName(e) }))} />
                        <p className="mt-1.5 text-muted">{effortWords(status.models.chat, status.effort)}</p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </Row>

            {recent > WARN_INCIDENTS_7D && (
              <p className="rounded-xl border border-bad/30 bg-bad/10 p-2 text-sm text-bad">
                The coach was stopped many times this week. Do not rely on him until this is looked at.
              </p>
            )}

            {incidents.length > 0 && (
              <details className="border-t border-line/60 pt-3">
                <summary className="flex cursor-pointer items-center gap-2 text-sm">
                  {recent > 0 && <ShieldAlert size={15} className="text-warn" aria-hidden />}
                  Times the app stopped him from saying something wrong: {recent} this week
                </summary>
                <p className="mt-2 text-xs text-muted">In {bySession.size} talk{bySession.size === 1 ? '' : 's'} in total.</p>
                <ul className="mt-2 space-y-1.5">
                  {(showAll ? incidents : incidents.slice(0, 6)).map((i) => (
                    <li key={i.id} className="rounded-xl bg-raised/60 p-2 text-sm">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium">{INCIDENT_WORDS[i.kind] ?? i.kind}</span>
                        <span className="text-xs text-muted">{new Date(i.at).toLocaleString()}{i.sessionId.startsWith('exam-') ? ' · exam' : ''}</span>
                      </div>
                      <p className="text-muted">{i.reason}</p>
                      <details className="text-xs text-muted">
                        <summary className="cursor-pointer">What he tried</summary>
                        <code className="block whitespace-pre-wrap break-all">{i.attempted}</code>
                      </details>
                    </li>
                  ))}
                </ul>
                {incidents.length > 6 && (
                  <Button size="sm" variant="ghost" className="mt-1" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${incidents.length}`}</Button>
                )}
              </details>
            )}

            {status?.anthropicKey && <CoachKnows />}
          </div>
        )}
      </Card>
    </div>
  );
}

const Keys = () => <a href="#keys" className="text-accent hover:underline">Keys</a>;

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-muted">{title}</p>
      {children}
    </div>
  );
}

/** One of several, as a button; `before`: something to press in front of it (hear a sample). */
function Choice({ on, title, onPick, before, children }: { on: boolean; title?: string; onPick: () => void; before?: ReactNode; children: ReactNode }) {
  return (
    <div title={title} className={cx('flex items-center gap-1 rounded-xl border px-1 py-1', on ? 'border-accent bg-accent/10' : 'border-line')}>
      {before}
      <button type="button" role="radio" aria-checked={on} className={cx('min-h-9 min-w-0 flex-1 truncate text-left text-sm', !before && 'px-2')} onClick={onPick}>{children}</button>
    </div>
  );
}
