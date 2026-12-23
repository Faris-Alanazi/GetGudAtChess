// Short ways to write an opening down (used by every file of this folder).
import type { Color, CourseDraw, CourseLine, CourseMove, CourseOpening } from '../types';

/** One move: how it is written, its idea in one short line, its marks, and other moves answered the same way. */
export const m = (san: string, idea: string, draw?: CourseDraw[], also?: string[]): CourseMove => ({
  san, idea, ...(draw ? { draw } : {}), ...(also ? { also } : {}),
});
export const arrow = (from: string, to: string, tone: CourseDraw['tone']): CourseDraw => ({ from, to, tone });
export const square = (from: string, tone: CourseDraw['tone']): CourseDraw => ({ from, tone });
/** The lines of one opening: `const ck = lineOf('caro-kann', 'black')`, then `ck('caro-panov', [...])`. */
export const lineOf = (opening: CourseOpening, side: Color) => (id: string, moves: CourseMove[]): CourseLine => ({ id, opening, side, moves });
/** The pin: the bishop on g4 looks through the knight on f3 at the queen on d1 (one arrow, one colour). */
export const PIN_F3 = [arrow('g4', 'd1', 'green')];
