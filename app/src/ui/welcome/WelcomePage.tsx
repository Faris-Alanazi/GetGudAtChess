// /welcome: the first steps of a fresh copy. Name, games, engine check, goal, train. One thing per screen.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, CloudDownload, Cpu, Dumbbell } from 'lucide-react';
import { coachApi } from '../../coach/api';
import { GOAL_SPEEDS, hasGoal, ratingSeries } from '../../eval';
import { syncChessCom } from '../../store/chesscom';
import { useApp } from '../../store/useApp';
import { analysedCount, useRun } from '../analyse/runStore';
import { APP_NAME, Logo } from '../brand/Logo';
import { GoalList } from '../goal/GoalList';
import { Button, Card, Segmented, cx } from '../kit';
import { batchChoices, firstBatch, firstStep, type WelcomeStep } from './steps';

const STEPS: WelcomeStep[] = ['name', 'check', 'goal', 'done'];

function Dots({ step }: { step: WelcomeStep }) {
  const at = STEPS.indexOf(step);
  return (
    <ol className="flex justify-center gap-2" aria-label={`Step ${at + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <li key={s} className={cx('h-2 w-2 rounded-full', i === at ? 'bg-accent' : i < at ? 'bg-accent/40' : 'bg-raised')} />
      ))}
    </ol>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </Card>
  );
}

function Skip({ onClick, children = 'Skip' }: { onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 px-1 text-sm text-muted underline-offset-4 hover:text-ink hover:underline">
      {children}
    </button>
  );
}

// ---------- 1. the chess.com name, and the games ----------

function NameStep({ onGames, onSkip }: { onGames: () => void; onSkip: () => void }) {
  const [name, setName] = useState(() => useApp.getState().settings.username);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const saved = useApp((s) => s.games.length);

  async function fetchGames(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      const r = await syncChessCom(name, setMessage);
      if (r.total > 0) return onGames();
      setFailed(true);
      setMessage('No games found for this name.');
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Step title="Your chess.com name">
      <form onSubmit={fetchGames} className="space-y-3">
        <input
          aria-label="Your chess.com name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm outline-none focus:border-info"
        />
        <Button type="submit" variant="primary" block icon={CloudDownload} disabled={busy || !name.trim()}>
          {busy ? 'Working…' : 'Get my games'}
        </Button>
      </form>
      <p className={cx('min-h-5 text-sm', failed ? 'text-bad' : 'text-muted')} aria-live="polite">
        {message || 'Only your public games are read.'}
      </p>
      {/* the download stopped half way: what came in is saved, so the steps can go on with it */}
      {failed && saved > 0 && <Button block onClick={onGames}>Go on with {saved} games</Button>}
      {!busy && <Skip onClick={onSkip}>Skip for now</Skip>}
    </Step>
  );
}

// ---------- 2. the engine check ----------

function CheckStep({ onStarted }: { onStarted: () => void }) {
  const games = useApp((s) => s.games);
  const start = useRun((s) => s.start);
  const total = games.filter((g) => g.plyCount > 0).length;
  const choices = batchChoices(total);
  const [count, setCount] = useState(choices[0].value);
  const all = count >= total;

  return (
    <Step title={`${games.length} games found`}>
      <p className="text-sm text-muted">The engine analyses them on this computer to find your weak spots.</p>
      {choices.length > 1 && <Segmented<number> label="How many games to analyse first" options={choices} value={count} onChange={setCount} />}
      <Button
        variant="primary"
        block
        icon={Cpu}
        onClick={() => {
          start(all ? undefined : { only: firstBatch(games, count) });
          onStarted();
        }}
      >
        {all ? `Analyse all ${total}` : `Analyse the latest ${count}`}
      </Button>
      <p className="text-xs text-muted">You can train while it runs.</p>
    </Step>
  );
}

// ---------- 3. the goals ----------

function GoalStep({ onNext }: { onNext: () => void }) {
  const any = useApp((s) => hasGoal(s.settings));
  // the mode played most is open at first, with a goal already filled in
  const [first] = useState(() => {
    const { games, settings } = useApp.getState();
    if (hasGoal(settings)) return null;
    const played = GOAL_SPEEDS.map((speed) => ({ speed, n: ratingSeries(games, speed).length })).sort((a, b) => b.n - a.n)[0];
    return played.n ? played.speed : 'rapid';
  });
  return (
    <Step title="Set a goal">
      <p className="text-sm text-muted">One for each mode you play. You can change them later.</p>
      <GoalList open={first} gold={!any} />
      {any ? <Button variant="primary" block onClick={onNext}>Next</Button> : <Skip onClick={onNext} />}
    </Step>
  );
}

// ---------- 4. done ----------

function DoneStep({ onStart }: { onStart: () => void }) {
  const running = useRun((s) => s.status === 'running' || s.status === 'paused');
  const [coach, setCoach] = useState<boolean | null>(null);
  useEffect(() => {
    coachApi.status().then((s) => setCoach(s.anthropicKey)).catch(() => {});
  }, []);
  return (
    <Step title="You are set">
      {running && <p className="text-sm text-muted">Your weak spots appear on Train as your games are analysed.</p>}
      {coach !== null && (
        <p className="flex items-center gap-2 text-sm text-muted">
          {coach && <CheckCircle2 size={16} className="shrink-0 text-good" aria-hidden />}
          {coach ? 'The coach is ready to talk.' : 'You have a coach. With a Claude key he understands anything you say: add it in Settings when you like.'}
        </p>
      )}
      <Button variant="primary" block icon={Dumbbell} onClick={onStart}>Start training</Button>
    </Step>
  );
}

export default function WelcomePage() {
  const navigate = useNavigate();
  const saveSettings = useApp((s) => s.saveSettings);
  const [step, setStep] = useState<WelcomeStep>(() => {
    const { games, analyses, settings } = useApp.getState();
    const run = useRun.getState().status;
    return firstStep({
      games: games.length,
      analysed: analysedCount(games, analyses),
      running: run === 'running' || run === 'paused',
      goalSet: hasGoal(settings),
    });
  });

  const finish = () => {
    // the setting is already changed on screen: go on even when saving it failed
    void saveSettings({ welcomeDone: true }).catch(() => {}).then(() => navigate('/'));
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-28 pt-8 md:pb-10 md:pt-14">
      <header className="flex flex-col items-center gap-2 text-center">
        <Logo size={64} />
        <h1 className="text-2xl font-semibold tracking-tight">{APP_NAME}</h1>
      </header>
      <Dots step={step} />
      {step === 'name' && <NameStep onGames={() => setStep('check')} onSkip={finish} />}
      {step === 'check' && <CheckStep onStarted={() => setStep('goal')} />}
      {step === 'goal' && <GoalStep onNext={() => setStep('done')} />}
      {step === 'done' && <DoneStep onStart={finish} />}
    </div>
  );
}
