// Totals for the progress charts: per day and per piece. Misses and time-outs are counted apart from the times: a
// time is the time of a right answer, never a miss or a time-out (timing.ts outcomeOf). Per square: skill.ts.
import type { Color } from '../contracts/types';
import { outcomeOf } from './timing';
import type { NotationAnswer, NotationMode, PieceName } from './types';

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Right answers and misses, their times, and the time-outs apart. */
export interface Totals {
  /** Average time of the right answers; null without one. */
  avgMs: number | null;
  /** Right answers and misses. */
  n: number;
  misses: number;
  timeouts: number;
}

function totals(list: NotationAnswer[]): Totals {
  const right: number[] = [];
  let misses = 0, timeouts = 0;
  for (const a of list) {
    const o = outcomeOf(a);
    if (o === 'right') right.push(a.ms);
    else if (o === 'miss') misses++;
    else timeouts++;
  }
  return { avgMs: avg(right), n: right.length + misses, misses, timeouts };
}

export interface DayTotal extends Totals { day: string; missRate: number }

/** Per day, oldest first, for one mode (and one side, when given): the average time of the right answers, the share
 *  of misses among the answers, and the time-outs apart. */
export function dailyTotals(answers: NotationAnswer[], mode: NotationMode, side?: Color): DayTotal[] {
  const by = new Map<string, NotationAnswer[]>();
  for (const a of answers) {
    if (a.mode !== mode || (side && a.side !== side)) continue;
    const k = dayKey(a.at);
    let list = by.get(k);
    if (!list) by.set(k, (list = []));
    list.push(a);
  }
  return [...by.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([day, list]) => {
    const t = totals(list);
    return { day, ...t, missRate: t.n ? t.misses / t.n : 0 };
  });
}

export interface PieceTotal extends Totals { piece: PieceName }

/** Play the move, per piece: slowest first (by the right answers' time), the pieces without a right answer last. */
export function pieceTotals(answers: NotationAnswer[]): PieceTotal[] {
  const by = new Map<PieceName, NotationAnswer[]>();
  for (const a of answers) {
    if (a.mode !== 'move' || !a.piece) continue;
    let list = by.get(a.piece);
    if (!list) by.set(a.piece, (list = []));
    list.push(a);
  }
  return [...by.entries()]
    .map(([piece, list]) => ({ piece, ...totals(list) }))
    .sort((a, b) => (b.avgMs ?? -1) - (a.avgMs ?? -1));
}
