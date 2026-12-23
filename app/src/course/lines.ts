// The openings course: every opening is a set of lines that merge into a tree (course/tree.ts), with a plan and a few
// traps. One file per opening in ./openings; the lists in openings/white.ts and openings/black.ts say which are in.
// The player's own side has one move in every position. The other side has the replies met most often worldwide
// (Lichess players rated 1000 to 1800, blitz and rapid): at most three, together about 80% of the games, and a fourth
// only where one game in twenty goes on with it (lines.test.ts).
// Every line is played through chess.js (lines.test.ts). Every move of the player was checked by the engine
// (scripts/course-tool.mjs check <opening id>): none stays more than 2 points of winning chance behind the engine's own
// first choice.
// Ideas are one short line each. Every sentence that says a piece attacks, guards or pins something was checked on
// the real position.
import { BLACK } from './openings/black';
import { WHITE } from './openings/white';
import type { CourseLine, CourseOpening, OpeningDef } from './types';

export const OPENINGS: OpeningDef[] = [...BLACK, ...WHITE];

/** Every line of every opening, in the order of the openings. */
export const COURSE_LINES: CourseLine[] = OPENINGS.flatMap((o) => o.lines);

/** A line by id. */
export const lineById = (id: string): CourseLine | undefined => COURSE_LINES.find((l) => l.id === id);

/** An opening by id. */
export const openingById = (id: string): OpeningDef | undefined => OPENINGS.find((o) => o.id === id);

/** The opening a line belongs to. */
export const openingOf = (l: CourseLine): OpeningDef => OPENINGS.find((o) => o.id === l.opening)!;

/**
 * Links of the old course (one page per lesson) and the opening each one now belongs to. "caro-d4" (against 1.d4)
 * led to an opening that is no longer in the course: its link says so.
 */
export const OLD_LESSONS: Record<string, CourseOpening> = {
  'caro-exchange': 'caro-kann',
  'caro-advance': 'caro-kann',
  'caro-classical': 'caro-kann',
};
