// The openings of today's 30 minutes: over all of his openings the one line to do now. The lines whose day has come first,
// then those he has begun, then a new one to learn: the same order as on the Openings page (shelf.ts).
import { nextStep, topOf } from './shelf';
import type { CourseProgress, OpeningDef } from './types';

/** One of his openings, with its lines in the order to learn them (the replies met most first). */
export interface Shelved { opening: OpeningDef; ids: string[] }
export interface OpeningsStep { opening: OpeningDef; lineId: string; how: 'practise' | 'learn' }

/** `after`: the line he has just played, which is not chosen again. Null: he knows every line and none is due. */
export function stepNow(shelf: Shelved[], progress: Record<string, CourseProgress | undefined>, now: number, after?: string): OpeningsStep | null {
  const steps = shelf.flatMap(({ opening, ids }) => {
    const others = ids.filter((id) => id !== after);
    const step = others.length ? nextStep(opening, others, progress, now) : null;
    return step && step.kind !== 'mixed' ? [{ opening, step }] : [];
  });
  const top = steps[topOf(steps.map((s) => s.step))];
  return top ? { opening: top.opening, lineId: top.step.lineId, how: top.step.kind === 'learn' ? 'learn' : 'practise' } : null;
}
