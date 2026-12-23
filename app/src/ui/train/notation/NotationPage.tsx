// Notation (/train/notation): two endless drills for reading the board's names fast.
// Find the square: click the square named over the board. Play the move: play the move named over it.
// The page opens paused (Start over the board, or Space / Enter). While it runs, each new target shows big in the
// middle of the board for a second, a small reminder stays in the panel, and every click says right or wrong (a glow
// and a sound). Pause (the button, Space or P) stops the clock and hides the target; so do a hidden tab, leaving the
// window, and changing the mode, the side or the position. A target's time counts only while it is on screen and the
// drill runs (drill.ts); a target left for a minute is saved as a time-out and the drill pauses. Every answer is
// saved, with the square he clicked on a miss; the panel shows this session's numbers (misses and time-outs apart) and
// how he is doing per side (Progress.tsx). Which square or move comes next: notation/picker.ts and movePicker.ts.
// The screen is the shared board frame (ui/frame), as on the game review: the side at the bottom (White, Black or
// Both) in the column left of the board; on the right the shared panel (SidePanel) with the mode and the position's
// setting at the top, the reminder, the numbers and the progress in the middle, and Start / Pause and Finish at the bottom.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Flag, Move, Pause, Play } from 'lucide-react';
import { useNotation } from '../../../notation/store';
import type { SideChoice } from '../../../notation/moves';
import { liveStats, seconds } from '../../../notation/timing';
import type { NotationAnswer, NotationMode } from '../../../notation/types';
import { RailButton, RailLine } from '../../board/BoardTools';
import { BoardFrame } from '../../frame/BoardFrame';
import { FullScreenTile } from '../../frame/FullScreenTile';
import { PlayerBar } from '../../frame/PlayerBar';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART, SidePanel } from '../../frame/SidePanel';
import type { SideMaterial } from '../../frame/material';
import { Button, Segmented, cx } from '../../kit';
import { DayLine, useTrainClock } from '../day';
import { BIG_SHOW_MS, drillKey, pausesOn } from './drill';
import { FindSquare, type NotationFrame } from './FindSquare';
import { PlayMove } from './PlayMove';
import { Progress } from './Progress';
import { loadSettings, saveSettings, type NotationSettings } from './settings';
import './notation.css';

const MODE_KEY = 'cc-notation-mode';
/** The bars above and below the board name the sides only: no taken pieces in this drill. */
const NO_MATERIAL: SideMaterial = { taken: [], plus: 0 };
const SIDES: { value: SideChoice; name: string; title: string }[] = [
  { value: 'white', name: 'White', title: 'White at the bottom' },
  { value: 'black', name: 'Black', title: 'Black at the bottom' },
  { value: 'both', name: 'Both', title: 'White or Black at the bottom, mixed' },
];

/** A dot in the side's colour, as on the bars by the board (Both: half and half). */
function SideDot({ side }: { side: SideChoice }) {
  const bg = side === 'white' ? '#F5EBDD' : side === 'black' ? '#111315' : 'linear-gradient(90deg, #F5EBDD 50%, #111315 50%)';
  return <span className="block h-3.5 w-3.5 rounded-full border border-[#5f6368]" style={{ background: bg }} />;
}

function Live({ answers }: { answers: NotationAnswer[] }) {
  const s = liveStats(answers);
  return (
    <>
      <dl className="grid grid-cols-3 gap-2 text-center" aria-label="This session">
        <div><dt className="text-xs text-muted">Average</dt><dd className="font-semibold tabular">{seconds(s.avgMs)}</dd></div>
        <div><dt className="text-xs text-muted">Missed</dt><dd className="font-semibold tabular">{s.misses}</dd></div>
        <div>
          <dt className="text-xs text-muted">Streak</dt>
          {/* a new number each time the streak grows: it pops (notation.css); only the number grows, not its column */}
          <dd className="font-semibold tabular"><span key={s.streak} className={cx('inline-block', s.streak > 0 && 'nt-pop')}>{s.streak}</span></dd>
        </div>
      </dl>
      {s.timeouts > 0 && (
        <p className="mt-1 text-center text-xs text-muted">{s.timeouts} timed out (no answer in a minute): not counted as missed</p>
      )}
    </>
  );
}

/** Over the board: while paused, the board dimmed with Start (or Paused and Continue); while it runs, the big target
 *  for a moment each time one comes. The big target lets every click through. */
function Cover({ parts, running, started, onStart }: { parts: NotationFrame; running: boolean; started: boolean; onStart: () => void }) {
  if (!running) {
    return (
      <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[10px] bg-[#111315]/50" data-cover="paused">
        {started ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-7 py-5 shadow-2xl">
            <p className="flex items-center gap-2 text-[15px] font-semibold"><Pause size={16} aria-hidden />Paused</p>
            <Button variant="primary" icon={Play} onClick={onStart} title="Space or Enter">Continue</Button>
          </div>
        ) : (
          <button type="button" onClick={onStart} title="Space or Enter"
            className="flex items-center gap-3 rounded-2xl bg-accent px-10 py-5 text-2xl font-bold text-deep shadow-2xl hover:bg-[#f8c95a]">
            <Play size={28} strokeWidth={2.5} aria-hidden />Start
          </button>
        )}
      </div>
    );
  }
  if (parts.phase !== 'asking') return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center" aria-hidden data-cover="target">
      <div key={parts.shown} className="nt-flash flex flex-col items-center bg-[#111315]/70 text-ink shadow-2xl"
        style={{ borderRadius: '4cqw', padding: '3cqw 6cqw' }}>
        <span className="font-bold leading-none tracking-tight" style={{ fontSize: parts.words ? '13cqw' : '17cqw' }}>{parts.target}</span>
        {parts.words && <span className="text-muted" style={{ fontSize: '3.2cqw', marginTop: '1.5cqw' }}>{parts.words}</span>}
      </div>
    </div>
  );
}

/** The small reminder at the top of the panel's middle: "Find g2", "Play Qd8". With "Flash 1 s" (Play the move) it goes
 *  after a second, with the big one: that is the option's purpose. It comes back while an answer is shown. */
function Reminder({ parts, mode, flash }: { parts: NotationFrame; mode: NotationMode; flash: boolean }) {
  const { phase, shown } = parts;
  const [hiddenAt, setHiddenAt] = useState(-1);
  useEffect(() => {
    if (!flash || phase !== 'asking') return;
    const t = window.setTimeout(() => setHiddenAt(shown), BIG_SHOW_MS);
    return () => window.clearTimeout(t);
  }, [flash, phase, shown]);
  const gone = flash && phase === 'asking' && hiddenAt === shown;
  return (
    <div aria-live="polite">
      {phase === 'paused' ? (
        <p className="text-[15px] leading-8 text-muted">Paused</p>
      ) : (
        <p className="flex items-baseline gap-2 text-[15px] text-muted">
          {mode === 'square' ? 'Find' : 'Play'}
          <b className="text-2xl font-bold text-ink" data-testid="nt-prompt" data-reason={parts.reason} data-side={parts.bottom}>{gone ? '?' : parts.target}</b>
        </p>
      )}
      {mode === 'move' && <p className="min-h-4 truncate text-xs text-muted">{phase === 'paused' || gone ? '' : parts.words}</p>}
    </div>
  );
}

export function NotationPage() {
  const [mode, setMode] = useState<NotationMode>(() => (localStorage.getItem(MODE_KEY) === 'move' ? 'move' : 'square'));
  const [settings, setSettings] = useState<NotationSettings>(loadSettings);
  const history = useNotation((s) => s.history);
  const session = useNotation((s) => s.session);
  const error = useNotation((s) => s.error);
  const [saved, setSaved] = useState('');
  const live = useMemo(() => session.filter((a) => a.mode === mode), [session, mode]);
  // the page opens paused; `started` tells Start (a new session) from Continue (after a pause)
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const runningNow = useRef(running);
  runningNow.current = running;
  // these minutes count for today's 30 as well
  useTrainClock('notation');

  // read the saved answers each time the page opens; leaving the page closes the session (each answer is saved already)
  useEffect(() => {
    const st = useNotation.getState();
    st.begin();
    void st.load();
    return () => void useNotation.getState().finish();
  }, []);

  function start() {
    setRunning(true);
    setStarted(true);
    setSaved('');
  }

  // no time counts when he is not looking: a hidden tab or another window pauses
  useEffect(() => {
    const stop = () => setRunning(false);
    const onVisibility = () => document.visibilityState === 'hidden' && stop();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', stop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', stop);
    };
  }, []);

  // Space or Enter starts, Space or P pauses
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = drillKey(e, runningNow.current);
      if (!k) return;
      e.preventDefault();
      if (k === 'run') start();
      else if (k === 'pause') setRunning(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(p: Partial<NotationSettings>) {
    const s = { ...settings, ...p };
    if (pausesOn(settings, s)) setRunning(false);
    setSettings(s);
    saveSettings(s);
  }
  function pickMode(m: NotationMode) {
    if (m !== mode) setRunning(false);
    setMode(m);
    setSaved('');
    try { localStorage.setItem(MODE_KEY, m); } catch { /* only remembered when the browser allows it */ }
  }
  function answer(a: NotationAnswer) {
    // a minute without an answer: he has probably walked away, so the drill pauses (the time-out is saved apart)
    if (a.timeout) setRunning(false);
    setSaved(a.timeout ? 'No answer for a minute: paused. Continue when you are ready.' : '');
    void useNotation.getState().answer(a);
  }
  async function finish() {
    setRunning(false);
    setStarted(false);
    const s = liveStats(live);
    await useNotation.getState().finish();
    setSaved(s.n ? `Saved: ${s.n} answer${s.n === 1 ? '' : 's'}, ${seconds(s.avgMs)} average.` : '');
  }

  // the left column: which side is at the bottom (the board's own toggle; no square names or pen in this drill), then
  // Full screen, as on every board
  const rail = (
    <>
      <div className="flex flex-col gap-1.5" role="group" aria-label="Side at the bottom">
        {SIDES.map((s) => (
          <RailButton key={s.value} icon={<SideDot side={s.value} />} name={s.name} on={settings.side === s.value}
            title={s.title} onClick={() => change({ side: s.value })} />
        ))}
      </div>
      <RailLine />
      <FullScreenTile />
    </>
  );

  const bar = (c: 'white' | 'black', toMove?: 'white' | 'black') => (
    <PlayerBar color={c} name={c === 'white' ? 'White' : 'Black'} material={NO_MATERIAL}
      tag={toMove === c ? <span className="text-xs text-muted">· to move</span> : undefined} />
  );

  /** A round is on: what is asked, its numbers and its buttons are in the panel. */
  const going = started || live.length > 0;
  const panel = (parts: NotationFrame) => (
    <SidePanel
      back={{ to: '/', label: 'Train' }}
      title="Notation"
      right={mode === 'square' ? (
        <Segmented small label="Position" value={settings.position} onChange={(v) => change({ position: v })}
          options={[
            { value: 'real', label: 'Real', title: 'The pieces of a position from your games' },
            { value: 'empty', label: 'Empty', title: 'An empty board' },
          ]} />
      ) : (
        <Segmented small label="Show the move" value={settings.show} onChange={(v) => change({ show: v })}
          options={[
            { value: 'stay', label: 'Stay', title: 'The move stays written in the panel' },
            { value: 'flash', label: 'Flash 1 s', title: 'The move shows for 1 second' },
          ]} />
      )}
      head={(
        <>
          <DayLine className="mt-1.5" />
          <Segmented wide className="mt-2" label="Mode" value={mode} onChange={pickMode}
            options={[{ value: 'square', label: 'Find the square', icon: Crosshair }, { value: 'move', label: 'Play the move', icon: Move }]} />
        </>
      )}
      note={saved && <p className="text-muted">{saved}</p>}
      // before a round the big Start on the board is the only button there is
      controls={going && (
        <>
          <button type="button" title={running ? 'Space or P' : 'Space or Enter'} onClick={running ? () => setRunning(false) : start}
            className={running ? PANEL_BAR : PANEL_GOLD}>
            {running ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />} {running ? 'Pause' : 'Continue'}
          </button>
          {live.length > 0 && (
            <button type="button" onClick={() => void finish()} className={PANEL_BAR}>
              <Flag size={15} aria-hidden /> Finish
            </button>
          )}
        </>
      )}
    >
      <div className="overflow-x-hidden" data-notation-body>
        {error && <p className="px-3 pt-2 text-sm text-warn" role="status">{error}</p>}
        {going && (
          <>
            <div className={PANEL_PART}><Reminder parts={parts} mode={mode} flash={mode === 'move' && settings.show === 'flash'} /></div>
            <div className="px-3 py-2"><Live answers={live} /></div>
          </>
        )}
        <Progress mode={mode} history={history} />
      </div>
    </SidePanel>
  );

  const frame = (parts: NotationFrame) => (
    <BoardFrame
      rail={rail}
      top={bar(parts.bottom === 'white' ? 'black' : 'white', parts.toMove)}
      bottom={bar(parts.bottom, parts.toMove)}
      board={
        // the big target's size follows the board's width (cqw)
        <div className="relative h-full w-full" style={{ containerType: 'inline-size' }}>
          {parts.board}
          <Cover parts={parts} running={running} started={started} onStart={start} />
        </div>
      }
      side={panel(parts)}
    />
  );

  return mode === 'square'
    ? <FindSquare settings={settings} running={running} onAnswer={answer} frame={frame} />
    : <PlayMove settings={settings} running={running} onAnswer={answer} frame={frame} />;
}
