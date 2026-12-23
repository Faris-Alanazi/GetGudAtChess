// One session, whatever the mode: it asks the trainer for the next item, shows it on the board (ItemBoard.tsx), saves
// each answer the moment it is judged, and hands over to the summary. What happens when (the items, the clock, the end)
// is in sitting.ts; this screen adds the waiting, the sounds and the saving. Leaving half-way keeps what he answered.
// The mixed questions go on until their minutes are over; the question on the board is then the last one.
import { useEffect, useRef, useState } from 'react';
import { Flag, Puzzle } from 'lucide-react';
import { focusName } from '../../eval';
import { MODE_MS, bestFor } from '../../rush/run';
import { useRush } from '../../rush/store';
import { useApp } from '../../store/useApp';
import { useDays } from '../../trainer/days';
import type { Summary, Trainer } from '../../trainer/types';
import { playSound } from '../board/sounds';
import { PANEL_SMALL } from '../frame/SidePanel';
import { Button, EmptyState, Page } from '../kit';
import { DayLine, useMinutesLeft } from '../train/day';
import { leftWords } from '../train/day/words';
import { attemptOf } from '../train/vision/round';
import { usedAt } from './clock';
import { homeWords, nothingWords } from './pageWords';
import { ItemBoard } from './ItemBoard';
import { rushRunOf, scoreOf, signOf, strikesOf, waitOf } from './play';
import { RushHead } from './RushHead';
import { beginSitting, isLastOne, numberOf, step, type Sitting, type Step } from './sitting';
import type { Choice, Finished } from './summary';
import { MODE_TITLE, tagsOf } from './words';

export function SessionScreen({ trainer, choice, minutes, clock: trained, onFinished, onHome }: {
  trainer: Trainer;
  choice: Choice;
  /** How long it may go on (ms), as the day stood when it began; null: it ends by itself. */
  minutes: number | null;
  /** His time on this page (useTrainClock). */
  clock: () => number;
  onFinished: (f: Finished) => void;
  /** Back to the page he chose it on, when there is nothing to show at the end. */
  onHome: () => void;
}) {
  const { mode, aims, clock } = choice;
  const limit = mode === 'rush' ? MODE_MS[clock] : null;
  const saveLooks = useApp((s) => s.saveVisionAttempts);
  const [most] = useState(minutes);
  const left = useMinutesLeft(trained, most);
  const out = left === 0;
  // the minutes of the mixed questions are over: that part of today is done, also when he leaves without looking how it went
  useEffect(() => { if (out) useDays.getState().finish('mix'); }, [out]);
  const [session] = useState(() => trainer.start(mode, { aims, clock }));
  const [sit, setSit] = useState(() => beginSitting(session, limit, Date.now()));
  // the newest state, for timers and for keys that come faster than the screen is drawn
  const now = useRef(sit);
  const latest = useRef({ trainer, onFinished, onHome });
  latest.current = { trainer, onFinished, onHome };
  const closed = useRef(false);

  async function finish(s: Sitting): Promise<Finished> {
    const t = latest.current.trainer;
    const best = bestFor(t.runs, clock);
    const ms = Math.min(limit ?? Infinity, usedAt(s.clock, Date.now()));
    const run = mode === 'rush' ? rushRunOf({ startedAt: s.startedAt, clock, aims: session.aims, ms, done: s.done }) : undefined;
    const summary = await t.finish(session, s.done, run)
      .catch((): Summary => ({ right: scoreOf(s.done), total: s.done.length, before: t.level, after: t.level, back: 0 }));
    // the run as it was saved: with the difficulty it began at
    const saved = run && (useRush.getState().runs.find((r) => r.id === run.id) ?? run);
    return { choice, done: s.done, ended: s.ended, summary, ...(saved ? { rush: { run: saved, best } } : {}) };
  }

  function send(e: Step) {
    const before = now.current;
    if (!before || closed.current) return;
    const after = step(before, session, e, Date.now());
    if (after === before) return;
    now.current = after;
    setSit(after);
    if (after.item === before.item) {
      const sign = signOf(before.play, after.play);
      if (sign) playSound(sign);
      // a look he checked also counts for his board vision level, as it always did
      if (sign && after.play.kind === 'look') void saveLooks([attemptOf(after.play.round, after.play.level, 'drill', Date.now())]).catch(() => {});
    }
    if (after.done.length > before.done.length) {
      const { item, result } = after.done[after.done.length - 1];
      void latest.current.trainer.answer(mode, item, result);
    }
    if (!after.ended) return;
    closed.current = true;
    if (after.done.length) void finish(after).then((f) => latest.current.onFinished(f));
    else latest.current.onHome();
  }
  const sendRef = useRef(send);
  sendRef.current = send;

  // the board goes on by itself: their move, their answer, a wrong move that leaves it again
  const wait = sit && waitOf(sit.play);
  useEffect(() => {
    if (wait === null) return;
    const t = window.setTimeout(() => sendRef.current({ type: 'act', act: { type: 'tick' } }), wait);
    return () => window.clearTimeout(t);
  }, [wait, sit?.play]);

  // he leaves the page in the middle: what he answered still counts, and a rush is saved
  useEffect(() => () => {
    const s = now.current;
    if (!s?.done.length || closed.current) return;
    closed.current = true;
    void finish(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!sit) {
    return (
      <Page title={MODE_TITLE[mode]}>
        <EmptyState icon={Puzzle} title="Nothing to ask right now" text={nothingWords(mode, trainer.ready) || undefined} action={<Button variant="primary" onClick={onHome}>{homeWords(mode)}</Button>} />
      </Page>
    );
  }

  const nth = numberOf(sit);
  return (
    <ItemBoard
      item={sit.item}
      play={sit.play}
      n={nth}
      title={MODE_TITLE[mode]}
      badge={left !== null ? leftWords(left) : session.total === null ? undefined : `${nth} of ${session.total}`}
      right={(
        <button type="button" className={PANEL_SMALL} onClick={() => send({ type: 'stop' })} title={sit.done.length ? 'Stop here and see how it went' : homeWords(mode)}>
          <Flag size={14} aria-hidden /> End now
        </button>
      )}
      head={(
        <>
          {mode === 'rush' && <RushHead clock={sit.clock} score={scoreOf(sit.done)} strikes={strikesOf(sit.done)} onTimeUp={() => send({ type: 'clock' })} />}
          {mode === 'aim' && <p className="mt-0.5 truncate text-sm text-muted">{session.aims.map(focusName).join(' · ')}</p>}
          <DayLine className="mt-1.5" />
        </>
      )}
      tags={tagsOf(sit.item, mode)}
      helps={mode !== 'rush'}
      next={{ label: isLastOne(sit, session, out) ? 'See how it went' : 'Next', onClick: () => send({ type: 'next', out }) }}
      onAct={(act) => send({ type: 'act', act })}
    />
  );
}
