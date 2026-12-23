// The start, pause and answer rules of the notation drills, as plain functions (drill.test.ts checks them).
// A target's time counts only while the drill runs and the target is on screen: pausing stops it, and continuing
// shows the same target again with its time from zero. After an answer the board shows right or wrong for a moment;
// no time counts then either, and the next target comes after it. A target left unanswered for a minute (MAX_MS) is a
// time-out: it is saved as one (not a miss, not a slow answer) and the drill pauses, since he has probably walked away.
import { answerMs, MAX_MS } from '../../../notation/timing';
import type { NotationSettings } from './settings';

/** A right answer: its square glows green this long, then the next target comes. */
export const RIGHT_MS = 400;
/** A wrong answer: the clicked square red and the right one green, this long. */
export const WRONG_MS = 800;
/** The big target over the board shows this long, then fades out in BIG_FADE_MS (notation.css, nt-flash). */
export const BIG_SHOW_MS = 1000;
export const BIG_FADE_MS = 300;

/** paused: nothing to answer and no time counts. asking: the target is on screen and its time counts.
 *  showing: an answer is on the board for a moment. */
export type Phase = 'paused' | 'asking' | 'showing';

export interface Drill {
  phase: Phase;
  /** When the target came on screen (performance.now()); null while no time counts. */
  since: number | null;
  /** The target was answered: the next start brings a new one. */
  done: boolean;
  /** Grows each time a target comes on screen: the big target over the board shows again. */
  shown: number;
}

/** A drill as the page opens: paused, its first target not shown yet. */
export const PAUSED: Drill = { phase: 'paused', since: null, done: false, shown: 0 };

export type DrillEvent =
  /** Start or Continue. */
  | { type: 'run'; now: number }
  /** Pause: the button, a key, the tab hidden, the window left, a setting changed. */
  | { type: 'pause' }
  /** An answer was given: it shows on the board for a moment. */
  | { type: 'answer' }
  /** The answer was shown: the next target comes. */
  | { type: 'next'; now: number }
  /** A new target took the place of the one on screen (a setting changed, the games came in). */
  | { type: 'retarget'; now: number }
  /** No answer within MAX_MS: the drill pauses, and the next start brings a new target. */
  | { type: 'timeout' };

/** The drill after an event. An event that does not apply now leaves it as it is (the very same object). */
export function drillStep(d: Drill, e: DrillEvent): Drill {
  switch (e.type) {
    case 'run':
      return d.phase === 'paused' ? { phase: 'asking', since: e.now, done: false, shown: d.shown + 1 } : d;
    case 'pause':
      return d.phase === 'paused' ? d : { ...d, phase: 'paused', since: null };
    case 'answer':
      return d.phase === 'asking' ? { ...d, phase: 'showing', since: null, done: true } : d;
    case 'next':
      return d.phase === 'showing' ? { phase: 'asking', since: e.now, done: false, shown: d.shown + 1 } : d;
    case 'retarget':
      return d.phase === 'paused' ? { ...d, done: false } : { phase: 'asking', since: e.now, done: false, shown: d.shown + 1 };
    case 'timeout':
      return d.phase === 'asking' ? { ...d, phase: 'paused', since: null, done: true } : d;
  }
}

/** How long until the target on screen times out, or null when no time counts now. */
export function timeoutIn(d: Drill, now: number): number | null {
  return d.phase === 'asking' && d.since != null ? Math.max(0, MAX_MS - (now - d.since)) : null;
}

/** The time taken on the target on screen, or null when no answer is taken now (paused, or an answer still shown). */
export function timeTaken(d: Drill, now: number): number | null {
  return d.phase === 'asking' && d.since != null ? answerMs(d.since, now) : null;
}

/** How long an answer stays on the board. */
export function showFor(ok: boolean): number {
  return ok ? RIGHT_MS : WRONG_MS;
}

/** Changing the side at the bottom, Real / Empty or Stay / Flash 1 s pauses the drill. */
export function pausesOn(before: NotationSettings, after: NotationSettings): boolean {
  return before.side !== after.side || before.position !== after.position || before.show !== after.show;
}

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
  target?: unknown;
}

/** He is typing in a box: keys are letters then, not shortcuts. */
function typingIn(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

/**
 * What a key does on the notation page: Space or Enter starts (or continues), Space or P pauses (P also continues).
 * 'hold': a key held down; nothing happens, but the key does nothing else either (no click on a focused button).
 * Not with Ctrl, Alt or Cmd, and not while typing in a box.
 */
export function drillKey(e: KeyLike, running: boolean): 'run' | 'pause' | 'hold' | null {
  if (e.ctrlKey || e.altKey || e.metaKey || typingIn(e.target)) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const act = k === ' ' || k === 'p' ? (running ? 'pause' : 'run') : k === 'Enter' && !running ? 'run' : null;
  return act && e.repeat ? 'hold' : act;
}
