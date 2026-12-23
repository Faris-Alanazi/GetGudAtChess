// One sitting, as plain steps: the item on the board, the clock, what he has done, and how it ended. The clock runs only
// while he has something to answer: it stands still from the moment an item is judged until he goes on to the next one
// ("when I click to the next puzzle, the time continues"). The screen shows it and saves (SessionScreen.tsx).
import { RUSH } from '../../rush/themes';
import type { Session, TrainerItem } from '../../trainer/types';
import { hold, isOut, newClock, run, type Clock } from './clock';
import { act, begin, isOver, resultOf, strikesOf, type Act, type Play, type Taken } from './play';

export interface Sitting {
  startedAt: number;
  clock: Clock;
  item: TrainerItem;
  play: Play;
  /** One for every item that was judged, the one on the board included. */
  done: Taken[];
  /** all: every item is done. strikes: three wrong answers. time: the clock ran out, or the minutes of the part. stopped: he ended it himself. */
  ended?: 'all' | 'strikes' | 'time' | 'stopped';
}

export type Step =
  | { type: 'act'; act: Act }
  /** "Next": only once the answer is out. `out`: the minutes of this part of the day are over, so it was the last one. */
  | { type: 'next'; out?: boolean }
  /** Look at the clock: the time may be over. */
  | { type: 'clock' }
  | { type: 'stop' };

/** `limit`: all the time there is (ms), or null. Null when there is nothing to ask. */
export function beginSitting(session: Session, limit: number | null, now: number): Sitting | null {
  const item = session.next([]);
  return item && { startedAt: now, clock: run(newClock(limit), now), item, play: begin(item, now), done: [] };
}

const threeWrong = (s: Sitting, session: Session): boolean => session.mode === 'rush' && strikesOf(s.done) >= RUSH.strikes;

/** The item on the board was the last one: the button then leads to how it went. */
export const isLastOne = (s: Sitting, session: Session, out = false): boolean =>
  !!resultOf(s.play) && (out || threeWrong(s, session) || (session.total !== null && s.done.length >= session.total));

/** Which item is on the board, counted from 1. */
export const numberOf = (s: Sitting): number => s.done.length + (resultOf(s.play) ? 0 : 1);

function acted(s: Sitting, a: Act, now: number): Sitting {
  const play = act(s.play, a, now);
  if (play === s.play) return s;
  const result = resultOf(play);
  if (!result) return { ...s, play };
  // judged before (his wrong move only left the board): the same answer, with the board as it is now
  if (resultOf(s.play)) return { ...s, play, done: [...s.done.slice(0, -1), { ...s.done[s.done.length - 1], play }] };
  return { ...s, play, clock: hold(s.clock, now), done: [...s.done, { item: s.item, result, at: now, play }] };
}

export function step(s: Sitting, session: Session, e: Step, now: number): Sitting {
  if (s.ended) return s;
  if (e.type === 'stop') return { ...s, clock: hold(s.clock, now), ended: 'stopped' };
  // the time is over: whatever he does now comes too late
  if (isOut(s.clock, now)) return { ...s, clock: hold(s.clock, now), ended: 'time' };
  if (e.type === 'act') return acted(s, e.act, now);
  if (e.type === 'clock' || !isOver(s.play)) return s;
  if (threeWrong(s, session)) return { ...s, ended: 'strikes' };
  if (e.out) return { ...s, ended: 'time' };
  const item = session.next(s.done);
  return item ? { ...s, item, play: begin(item, now), clock: run(s.clock, now) } : { ...s, ended: 'all' };
}
