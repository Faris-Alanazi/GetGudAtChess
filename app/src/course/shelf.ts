// "Your openings": the two the course begins with and those he has begun, and the one thing to do next in each of them.
import { lineState, practiceOrder } from './trainer';
import { trapId } from './trap';
import type { CourseProgress, OpeningDef } from './types';

type Progress = Record<string, CourseProgress | undefined>;

const records = (o: OpeningDef, progress: Progress): CourseProgress[] =>
  [...o.lines.map((l) => l.id), ...(o.traps ?? []).map(trapId)].flatMap((id) => progress[id] ?? []);

/** He has looked at one of its lines to the end, practised one, or played one of its traps. */
export const begun = (o: OpeningDef, progress: Progress): boolean => records(o, progress).length > 0;

/** When he last did something in it (0: never). */
const lastDone = (o: OpeningDef, progress: Progress) => Math.max(0, ...records(o, progress).map((p) => p.lastAt ?? p.seenAt ?? 0));

/** The course's two first; then those he has begun, the latest first. */
export function shelf(openings: OpeningDef[], progress: Progress): OpeningDef[] {
  const others = openings.filter((o) => !o.main && begun(o, progress)).sort((a, b) => lastDone(b, progress) - lastDone(a, progress));
  return [...openings.filter((o) => o.main), ...others];
}

/** What the shelf is called: someone who has begun nothing yet has no openings here. */
export const shelfName = (openings: OpeningDef[], progress: Progress): string => (openings.some((o) => begun(o, progress)) ? 'Your openings' : 'Start with these');

export interface NextStep {
  /** refresh: learned lines whose day has come. practise: lines begun. learn: new lines. mixed: all are learned. */
  kind: 'refresh' | 'practise' | 'learn' | 'mixed';
  /** The line to start with, and how many lines wait for the same. */
  lineId: string;
  count: number;
}

/** `ids`: the opening's lines in the order to learn them (the replies met most first). */
export function nextStep(o: OpeningDef, ids: string[], progress: Progress, now: number): NextStep {
  const order = practiceOrder(ids, progress, now);
  const due = order.filter((id) => lineState(progress[id], now) === 'due');
  if (due.length) return { kind: 'refresh', lineId: due[0], count: due.length };
  const left = order.filter((id) => lineState(progress[id], now) !== 'learned');
  // begun: practised once at least, or only looked at to its end
  const open = left.filter((id) => progress[id]);
  if (open.length) return { kind: 'practise', lineId: open[0], count: open.length };
  if (left.length) return { kind: 'learn', lineId: left[0], count: left.length };
  return { kind: 'mixed', lineId: order[0] ?? o.lines[0]?.id ?? '', count: ids.length };
}

/** After a run of `lineId`: the line to go on with, one he has met to practise or a new one to learn first. Null: he knows
 *  all the others, and none is due (then Mixed keeps them fresh). */
export function lineAfter(ids: string[], lineId: string, progress: Progress, now: number): { lineId: string; how: 'practise' | 'learn' } | null {
  const id = practiceOrder(ids.filter((x) => x !== lineId), progress, now)[0];
  if (!id || lineState(progress[id], now) === 'learned') return null;
  return { lineId: id, how: progress[id] ? 'practise' : 'learn' };
}

const RANK = { refresh: 0, practise: 1, learn: 2, mixed: 3 };
/** Which of these steps to do now (its place in the list; -1 for an empty list). */
export function topOf(steps: Pick<NextStep, 'kind' | 'count'>[]): number {
  let best = -1;
  steps.forEach((s, i) => {
    const b = steps[best];
    if (!b || RANK[s.kind] < RANK[b.kind] || (s.kind === b.kind && s.count > b.count)) best = i;
  });
  return best;
}
