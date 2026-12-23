// The running, pausing and answering of one notation drill (Find the square, Play the move); the rules are in drill.ts.
// The page says whether the drill runs; the drill keeps its target, the time on it, and the answer shown for a moment.
// A target left for a minute times out: `timedOut` saves it as a time-out (the page then pauses).
import { useEffect, useRef, useState } from 'react';
import { playSound } from '../../board/sounds';
import { PAUSED, drillStep, showFor, timeTaken, timeoutIn, type Drill } from './drill';

export interface DrillView<T, F> {
  /** The square or move to find, with its position. */
  target: T;
  /** What the board shows while an answer is shown (the right and wrong squares), else null. */
  feedback: F | null;
  drill: Drill;
}

/**
 * `fresh` makes a new target from nothing (a setting changed); `after` the one that follows `cur` (the same position
 * may stay). Both may be called again later: they read the latest settings.
 */
export function useDrill<T, F>(running: boolean, fresh: () => T, after: (cur: T) => T, timedOut?: (cur: T) => void) {
  const [view, setView] = useState<DrillView<T, F>>(() => ({ target: fresh(), feedback: null, drill: PAUSED }));
  const ref = useRef(view);
  const make = useRef({ fresh, after, timedOut });
  make.current = { fresh, after, timedOut };
  const timer = useRef(0);
  const put = (v: DrillView<T, F>) => {
    ref.current = v;
    setView(v);
  };

  // Start, Continue and Pause come from the page. Continuing after an answer that was still showing brings the next target.
  useEffect(() => {
    window.clearTimeout(timer.current);
    const cur = ref.current;
    if (running) {
      if (cur.drill.phase !== 'paused') return;
      const target = cur.drill.done ? make.current.after(cur.target) : cur.target;
      put({ target, feedback: null, drill: drillStep(cur.drill, { type: 'run', now: performance.now() }) });
    } else {
      const drill = drillStep(cur.drill, { type: 'pause' });
      if (drill !== cur.drill || cur.feedback) put({ ...cur, feedback: null, drill });
    }
  }, [running]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // a target on screen for a minute without an answer: a time-out, and the drill pauses
  const asking = view.drill.phase === 'asking' ? view.drill.shown : -1;
  useEffect(() => {
    const wait = asking < 0 ? null : timeoutIn(ref.current.drill, performance.now());
    if (wait == null) return;
    const t = window.setTimeout(() => {
      const cur = ref.current;
      if (cur.drill.phase !== 'asking' || cur.drill.shown !== asking) return;
      put({ ...cur, feedback: null, drill: drillStep(cur.drill, { type: 'timeout' }) });
      make.current.timedOut?.(cur.target);
    }, wait);
    return () => window.clearTimeout(t);
  }, [asking]);

  return {
    ...view,
    /** The target on screen and the time taken on it, or null when no answer is taken now. */
    take(): { target: T; ms: number } | null {
      const cur = ref.current;
      const ms = timeTaken(cur.drill, performance.now());
      return ms == null ? null : { target: cur.target, ms };
    },
    /** Shows an answer on the board for a moment, with its sound; then the next target comes. */
    show(ok: boolean, feedback: F) {
      const cur = ref.current;
      playSound(ok ? 'move' : 'error');
      put({ ...cur, feedback, drill: drillStep(cur.drill, { type: 'answer' }) });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const c = ref.current;
        if (c.drill.phase !== 'showing') return;
        put({ target: make.current.after(c.target), feedback: null, drill: drillStep(c.drill, { type: 'next', now: performance.now() }) });
      }, showFor(ok));
    },
    /** A new target in place of the one on screen: the settings changed, or the games came in. */
    retarget() {
      window.clearTimeout(timer.current);
      const cur = ref.current;
      put({ target: make.current.fresh(), feedback: null, drill: drillStep(cur.drill, { type: 'retarget', now: performance.now() }) });
    },
  };
}
