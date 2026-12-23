// One item on the board, whatever its kind: a puzzle (find.ts), "Safe or not?" (safe.ts) or board vision
// (train/vision/round.ts). The session screen knows only these few functions, so every kind of practice works the same.
// Below: a sitting, the items he has done, and the saved rush.
import { startRun, toRun } from '../../rush/run';
import type { FocusKey, RushItem, RushMode, RushRun } from '../../rush/types';
import type { DoneItem, ItemResult, TrainerItem } from '../../trainer/types';
import { MOVE_MS, beginRound, checkRound, clearTaps, isLastLook, nextLook, playRoundMove, roundClean, tapSquare, type LookRound } from '../train/vision/round';
import { beginFind, findMove, findResult, showAnswer, tickFind, waitFind, type FindPlay } from './find';
import { beginSafe, playReply, safeResult, saySafe, showReply, tickSafe, waitSafe, type SafePlay } from './safe';

export interface LookPlay { kind: 'look'; round: LookRound; level: number }
export type Play = FindPlay | SafePlay | LookPlay;

export type Act =
  /** The board waited long enough (waitOf). */
  | { type: 'tick' }
  | { type: 'move'; uci: string }
  | { type: 'hint' }
  /** "Show the answer", and "Show me" for their answer in "Safe or not?". */
  | { type: 'show' }
  | { type: 'say'; safe: boolean }
  | { type: 'tap'; square: string }
  | { type: 'clear' }
  /** Board vision: check the taps; pressed again, the next look. */
  | { type: 'check' };

export function begin(item: TrainerItem, now: number): Play {
  if (item.kind === 'puzzle') return beginFind(item.puzzle, now);
  if (item.kind === 'safe') return beginSafe(item.round, now);
  return { kind: 'look', round: beginRound(item.stretch, item.looks), level: item.level };
}

function actFind(p: FindPlay, a: Act, now: number): FindPlay {
  if (a.type === 'move') return findMove(p, a.uci, now);
  if (a.type === 'show') return showAnswer(p, now);
  if (a.type === 'hint') return p.phase === 'solve' && !p.hint ? { ...p, hint: true } : p;
  return a.type === 'tick' ? tickFind(p, now) : p;
}

function actSafe(p: SafePlay, a: Act, now: number): SafePlay {
  if (a.type === 'say') return saySafe(p, a.safe, now);
  if (a.type === 'move') return playReply(p, a.uci);
  if (a.type === 'show') return showReply(p);
  return a.type === 'tick' ? tickSafe(p) : p;
}

function actLook(p: LookPlay, a: Act, now: number): LookPlay {
  const r = p.round;
  let next: LookRound = r;
  if (a.type === 'tick') next = playRoundMove(r, now);
  else if (a.type === 'tap') next = tapSquare(r, a.square);
  else if (a.type === 'clear') next = clearTaps(r);
  else if (a.type === 'check') next = r.phase === 'ask' ? checkRound(r, now) : nextLook(r, now) ?? r;
  return next === r ? p : { ...p, round: next };
}

export function act(p: Play, a: Act, now: number): Play {
  if (p.kind === 'puzzle') return actFind(p, a, now);
  return p.kind === 'safe' ? actSafe(p, a, now) : actLook(p, a, now);
}

/** How long the board waits before it goes on by itself (then: 'tick'); null: it waits for him. */
export function waitOf(p: Play): number | null {
  if (p.kind === 'puzzle') return waitFind(p);
  if (p.kind === 'safe') return waitSafe(p);
  return p.round.phase === 'move' ? MOVE_MS : null;
}

/** The answer is out: the study board opens and Next goes on. */
export const isOver = (p: Play): boolean => (p.kind === 'look' ? p.round.phase === 'checked' && isLastLook(p.round) : p.phase === 'over');

/** How it went, as soon as it is judged (his wrong move may still stand on the board); null before that. */
export function resultOf(p: Play): ItemResult | null {
  if (p.kind === 'puzzle') return findResult(p);
  if (p.kind === 'safe') return safeResult(p);
  return isOver(p) ? { ok: roundClean(p.round.results), ms: p.round.results.reduce((t, r) => t + r.ms, 0) } : null;
}

/** The sign to hear for this step: right, missed, or none (an answer he only asked for says nothing). */
export function signOf(before: Play, after: Play): 'solved' | 'missed' | null {
  if (before.kind === 'look' && after.kind === 'look') {
    const { results } = after.round;
    return results.length > before.round.results.length ? (roundClean(results.slice(-1)) ? 'solved' : 'missed') : null;
  }
  if (resultOf(before) || !resultOf(after)) return null;
  if (after.kind === 'puzzle') return after.end === 'solved' ? 'solved' : after.end === 'missed' ? 'missed' : null;
  if (after.kind !== 'safe' || after.said === after.round.safe && after.sawWhy !== false) return 'solved';
  return after.said !== after.round.safe || after.phase === 'mark' ? 'missed' : null;
}

/** The same item with its answer out, to look at it again from the summary. */
export const settled = (p: Play): Play => (resultOf(p) && !isOver(p) ? act(p, { type: 'tick' }, 0) : p);

// ----- a sitting -----

/** An item he has done, with the board as he left it. */
export interface Taken extends DoneItem { play: Play }

export const scoreOf = (done: readonly DoneItem[]): number => done.filter((d) => d.result.ok).length;
export const strikesOf = (done: readonly DoneItem[]): number => done.length - scoreOf(done);

/** A rush, in the shape it is saved in. `ms`: the time he played, reading left out. */
export function rushRunOf(o: { startedAt: number; clock: RushMode; aims: FocusKey[]; ms: number; done: readonly DoneItem[] }): RushRun {
  const items = o.done.flatMap(({ item, result }): RushItem[] => {
    if (item.kind !== 'puzzle') return [];
    const { id, source, themes, rating, fen, solution } = item.puzzle;
    return [{ puzzleId: id, source, themes, rating, ok: result.ok, ms: result.ms, fen, solution, ...(result.played ? { played: result.played } : {}) }];
  });
  const run = startRun(o.clock, o.aims, o.startedAt);
  return toRun({ ...run, endsAt: null, score: scoreOf(o.done), strikes: strikesOf(o.done), items, over: true }, o.startedAt + o.ms);
}
