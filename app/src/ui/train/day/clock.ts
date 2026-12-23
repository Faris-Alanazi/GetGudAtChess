// Measures how long he trains. The clock runs while a training page is open and in front and he has done something in the
// last two minutes (a move, a key, the mouse), so a page left open counts for nothing. The time goes to its part of the
// day (trainer/days.ts), which also saves it.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimePart } from '../../../trainer/day';
import { useDays } from '../../../trainer/days';

/** Without doing anything for this long he is away. */
const AWAY = 120_000;
/** How often it looks, and the most one look can add (the computer may have slept in between). */
const LOOK = 5_000;
const MOST = 2 * LOOK;
const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** What counts of the time since the last look. */
export function trained(o: { last: number; now: number; acted: number; front: boolean }): number {
  if (!o.front || o.now - o.acted > AWAY) return 0;
  return Math.max(0, Math.min(MOST, o.now - o.last));
}

const inFront = () => document.visibilityState === 'visible' && document.hasFocus();

/** For a training page: counts its time for `part` (null: it does not count now). Gives the time counted since the page opened, up to this moment. */
export function useTrainClock(part: TimePart | null): () => number {
  const counted = useRef(0);
  /** The time since the last look; reading it changes nothing. */
  const since = useRef<() => number>(() => 0);
  useEffect(() => {
    const days = useDays.getState();
    void days.load();
    if (!part) return;
    let last = Date.now();
    let acted = last;
    let front = inFront();
    since.current = () => trained({ last, now: Date.now(), acted, front });
    const look = () => {
      const ms = since.current();
      last = Date.now();
      front = inFront();
      if (!ms) return;
      counted.current += ms;
      days.add(part, ms);
    };
    const did = () => { acted = Date.now(); };
    const turned = () => {
      look();
      // away: keep it. Back: another window may have gone on with the day
      if (front) void days.refresh(); else days.save();
    };
    const leaves = () => { look(); days.save(true); };
    const timer = window.setInterval(look, LOOK);
    for (const s of SIGNS) window.addEventListener(s, did, { passive: true, capture: true });
    for (const s of ['focus', 'blur']) window.addEventListener(s, turned);
    document.addEventListener('visibilitychange', turned);
    window.addEventListener('pagehide', leaves);
    return () => {
      look();
      since.current = () => 0;
      days.save();
      window.clearInterval(timer);
      for (const s of SIGNS) window.removeEventListener(s, did, { capture: true });
      for (const s of ['focus', 'blur']) window.removeEventListener(s, turned);
      document.removeEventListener('visibilitychange', turned);
      window.removeEventListener('pagehide', leaves);
    };
  }, [part]);
  return useCallback(() => counted.current + since.current(), []);
}

/** What is left of `limit` on that clock, in whole minutes; 0 when it is over, null without a limit. It counts from when this begins. */
export function useMinutesLeft(clock: () => number, limit: number | null): number | null {
  const [from] = useState(clock);
  const left = () => (limit === null ? null : Math.max(0, Math.ceil((limit - (clock() - from)) / 60_000)));
  const [minutes, setMinutes] = useState(left);
  useEffect(() => {
    const timer = window.setInterval(() => setMinutes(left()), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, limit, from]);
  return minutes;
}
