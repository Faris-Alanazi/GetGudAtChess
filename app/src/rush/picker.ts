// How hard the puzzles of a rush are: where it begins and how it climbs. Which puzzle comes next: trainer/session.ts.
import { RUSH } from './themes';

/** A rush begins this much under his level (about 88% right), but never under the easiest puzzles. */
export const RUSH_UNDER = 350;
export const RUSH_FLOOR = 400;
export const rushStart = (level: number): number => Math.max(RUSH_FLOOR, Math.round(level - RUSH_UNDER));
/** How hard the next puzzle is after `solved` right ones: a step harder each time, up to the hardest there are. */
export const rushRating = (start: number, solved: number): number => Math.min(RUSH.maxRating, start + RUSH.stepRating * Math.max(0, solved));

/** A small seeded random source (mulberry32), for tests that give the same answer every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
