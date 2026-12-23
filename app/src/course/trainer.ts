// Pure logic of the openings course: a line move by move, playing it from memory, and when a learned line comes back.
import { Chess } from 'chess.js';
import type { Color } from '../contracts/types';
import type { CourseDraw, CourseLine, CourseProgress } from './types';

export interface LinePly {
  /** 1 for the first move of the game, 2 for the reply, and so on. */
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** The player's own move (the side they play). */
  mine: boolean;
  idea: string;
  draw: CourseDraw[];
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The move number and dots a reader expects: "1.", "1...". */
export function moveLabel(ply: number): string {
  const n = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${n}.` : `${n}...`;
}

/** Plays a line from the start. Throws with the move number when a move is not legal. */
export function expandLine(moves: { san: string; idea?: string; draw?: CourseDraw[] }[], side: Color): LinePly[] {
  const chess = new Chess();
  const out: LinePly[] = [];
  moves.forEach((m, i) => {
    const ply = i + 1;
    const fenBefore = chess.fen();
    const color: Color = chess.turn() === 'w' ? 'white' : 'black';
    let played;
    try {
      played = chess.move(m.san);
    } catch {
      throw new Error(`Move ${moveLabel(ply)}${m.san} is not legal`);
    }
    out.push({
      ply,
      san: played.san,
      uci: played.from + played.to + (played.promotion ?? ''),
      fenBefore,
      fenAfter: chess.fen(),
      mine: color === side,
      idea: m.idea ?? '',
      draw: m.draw ?? [],
    });
  });
  return out;
}

/** The moves of a line, played out. */
export const pliesOf = (line: CourseLine): LinePly[] => expandLine(line.moves, line.side);

/** A line is learned after this many runs without a slip in a row. */
export const LEARNED_AFTER = 3;

/** A run from memory through a line (or a trap). Some moves he must find; the others play by themselves. */
export interface Run {
  /** How many moves of the line stand on the board. */
  shown: number;
  /** Wrong tries, and the moves (0 for the first of the line) where he made one. */
  slips: number;
  slipped: number[];
  /** He has just tried another move here: the line's own move may be shown now. */
  missed: boolean;
}

export const startRun = (shown: number): Run => ({ shown, slips: 0, slipped: [], missed: false });

/** Which moves of a line he must find (0 for the first): his own, after the first `from` moves. */
export const asksOf = (plies: LinePly[], from: number): number[] => plies.flatMap((p, i) => (p.mine && i >= from ? [i] : []));

/** His try at the move on turn (uci, with the promotion letter if any). Only the line's own move goes on the board. */
export function tryMove(plies: LinePly[], run: Run, uci: string): { run: Run; ok: boolean } {
  const turn = plies[run.shown];
  if (!turn) return { run, ok: false };
  if (uci === turn.uci) return { run: playNext(run), ok: true };
  const slipped = run.slipped.includes(run.shown) ? run.slipped : [...run.slipped, run.shown];
  return { run: { ...run, slips: run.slips + 1, slipped, missed: true }, ok: false };
}

/** The move on turn goes on the board. */
export const playNext = (run: Run): Run => ({ ...run, shown: run.shown + 1, missed: false });

/** A learned line comes back after this many days; every clean refresh moves it one step on, and the last step repeats. */
export const COMEBACK_DAYS = [7, 21, 60, 120];
const DAY = 86_400_000;

/** Midnight, on the clock of his computer, of the day `days` after `now`: things come back in days, not in hours. */
export function dayAfter(now: number, days: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** Days until a learned line comes back, by its step (CourseProgress.fresh); below 0 the last run had a slip: tomorrow. */
const daysFor = (fresh: number) => (fresh < 0 ? 1 : COMEBACK_DAYS[Math.min(fresh, COMEBACK_DAYS.length - 1)]);

/** When a learned line should be played again. One learned before 22 Dec 2026 has no date yet: a week after its last run. */
export function dueOf(p: CourseProgress | undefined): number | undefined {
  if (p?.learnedAt === undefined) return undefined;
  return p.dueAt ?? dayAfter(p.lastAt ?? p.learnedAt, COMEBACK_DAYS[0]);
}

/** new: never practised. started: practised, not learned yet. learned. due: learned, and time to refresh it. */
export type LineState = 'new' | 'started' | 'learned' | 'due';

export function lineState(p: CourseProgress | undefined, now: number): LineState {
  const due = dueOf(p);
  if (due !== undefined) return due <= now ? 'due' : 'learned';
  return p && p.attempts > 0 ? 'started' : 'new';
}

/**
 * The saved progress after one finished run. Before a line is learned, a slip starts the clean runs again from 0.
 * A learned line stays learned: a clean run on its day moves it one step on (COMEBACK_DAYS), a clean run before its
 * day counts from today with the same step, and a slip brings it back tomorrow, at the first step.
 */
export function gradeRun(p: CourseProgress | undefined, id: string, slips: number, now: number): CourseProgress {
  const base: CourseProgress = p ?? { id, attempts: 0, cleanRuns: 0, slips: 0 };
  const cleanRuns = slips === 0 ? base.cleanRuns + 1 : 0;
  const out: CourseProgress = {
    ...base,
    id,
    attempts: base.attempts + 1,
    cleanRuns,
    slips: base.slips + slips,
    lastAt: now,
  };
  const due = dueOf(base);
  if (due === undefined) {
    if (cleanRuns < LEARNED_AFTER) return out;
    out.learnedAt = now;
    out.fresh = 0;
  } else {
    const step = base.fresh ?? 0;
    out.fresh = slips > 0 ? -1 : due <= now ? step + 1 : step;
  }
  out.dueAt = dayAfter(now, daysFor(out.fresh));
  return out;
}

/** "tomorrow", "in 7 days": from today to a day to come. */
const until = (due: number, now: number) => {
  const days = Math.round((due - dayAfter(now, 0)) / DAY);
  return days <= 1 ? 'tomorrow' : `in ${days} days`;
};

/** What a finished run did to a line (`p`: its progress after the run). */
export function afterRun(p: CourseProgress, slips: number, now: number): string {
  const due = dueOf(p);
  if (due === undefined) return slips ? `${LEARNED_AFTER} clean runs in a row learn a line.` : `${p.cleanRuns} of ${LEARNED_AFTER} clean runs in a row.`;
  const back = `It comes back ${until(due, now)}.`;
  return slips ? back : `${p.learnedAt === p.lastAt ? 'This line is learned' : 'You still know it'}. ${back}`;
}

/** How far a line is, in a few words. */
export function progressLabel(p: CourseProgress | undefined, now: number): string {
  const due = dueOf(p);
  if (due !== undefined) return due <= now ? 'Learned, time to refresh it' : `Learned, back ${until(due, now)}`;
  if (p && p.attempts > 0) return `${Math.min(p.cleanRuns, LEARNED_AFTER)} of ${LEARNED_AFTER} clean runs`;
  if (p?.seenAt !== undefined) return 'Seen, not practised yet';
  return 'New';
}

const TURN: Record<LineState, number> = { due: 0, started: 1, new: 3, learned: 4 };

/**
 * The lines in the order to practise them: the ones to refresh (the longest waiting first), the ones begun, the ones
 * he has looked at, the new ones, and last the learned ones, the next to come back first. Otherwise the order given
 * (the replies met most).
 */
export function practiceOrder(ids: string[], progress: Record<string, CourseProgress | undefined>, now: number): string[] {
  const turn = (p: CourseProgress | undefined) => (p && lineState(p, now) === 'new' ? 2 : TURN[lineState(p, now)]);
  const rows = ids.map((id, i) => ({ id, i, turn: turn(progress[id]), due: dueOf(progress[id]) ?? 0 }));
  return rows.sort((a, b) => a.turn - b.turn || a.due - b.due || a.i - b.i).map((r) => r.id);
}

/** How many lines are learned (those to refresh too), how many are to refresh today, and the line to do next. */
export function summarise(lines: CourseLine[], progress: Record<string, CourseProgress | undefined>, now: number): { lines: number; learned: number; due: number; nextLineId: string } {
  const states = lines.map((l) => lineState(progress[l.id], now));
  const due = states.filter((s) => s === 'due').length;
  return {
    lines: lines.length,
    learned: due + states.filter((s) => s === 'learned').length,
    due,
    nextLineId: practiceOrder(lines.map((l) => l.id), progress, now)[0] ?? '',
  };
}
