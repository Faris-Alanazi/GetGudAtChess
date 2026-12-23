// The openings course: what other pages use.
import { useEffect } from 'react';
import { OPENINGS } from './lines';
import { shelf } from './shelf';
import { useCourse } from './store';
import { summarise } from './trainer';

export { COURSE_LINES, OPENINGS, lineById, openingById, openingOf } from './lines';
export { leftCourse, leftCourseIn, type LeftCourse } from './inGame';
export { useCourse } from './store';
export * from './trainer';
export type * from './types';

/**
 * What the Train page shows about the openings course: the lines of his own openings (the two he plays and those he
 * has begun), how many are learned, and how many should be refreshed today. Loads the saved progress the first time.
 */
export function useCourseSummary(): { lines: number; learned: number; due: number; nextLineId: string } {
  const progress = useCourse((s) => s.progress);
  const loaded = useCourse((s) => s.loaded);
  const load = useCourse((s) => s.load);
  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);
  return summarise(shelf(OPENINGS, progress).flatMap((o) => o.lines), progress, Date.now());
}
