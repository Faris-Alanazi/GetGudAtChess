import { describe, expect, it } from 'vitest';
import { stepNow, type Shelved } from './today';
import { LEARNED_AFTER, gradeRun } from './trainer';
import type { CourseProgress, OpeningDef } from './types';

const def = (id: string, lines: string[]): Shelved =>
  ({ opening: { id, main: true, lines: lines.map((l) => ({ id: l })) } as unknown as OpeningDef, ids: lines });
const CARO = def('caro-kann', ['c1', 'c2']);
const PONZIANI = def('ponziani', ['p1', 'p2', 'p3']);
const day = (n: number) => new Date(2027, 2, n, 12).getTime();
const learned = (id: string, when: number): CourseProgress => {
  let p: CourseProgress | undefined;
  for (let i = 0; i < LEARNED_AFTER; i++) p = gradeRun(p, id, 0, when);
  return p!;
};
const step = (progress: Record<string, CourseProgress>, now: number, after?: string) => {
  const s = stepNow([CARO, PONZIANI], progress, now, after);
  return s && `${s.opening.id} ${s.lineId} ${s.how}`;
};

describe('the openings of the day', () => {
  it('lines whose day has come first, whichever opening they are in', () => {
    expect(step({ p2: learned('p2', day(1)), c1: gradeRun(undefined, 'c1', 0, day(8)) }, day(9))).toBe('ponziani p2 practise');
  });
  it('then a line he has begun, then a new one to learn', () => {
    expect(step({ c1: learned('c1', day(1)), p1: gradeRun(undefined, 'p1', 1, day(1)) }, day(2))).toBe('ponziani p1 practise');
    expect(step({ c1: learned('c1', day(1)), p1: learned('p1', day(1)) }, day(2))).toBe('ponziani p2 learn');
    expect(step({}, day(1))).toBe('ponziani p1 learn');
  });
  it('after a run it is another line', () => {
    const p = { p1: gradeRun(undefined, 'p1', 0, day(1)) };
    expect(step(p, day(1))).toBe('ponziani p1 practise');
    expect(step(p, day(1), 'p1')).toBe('caro-kann c1 learn');
  });
  it('is nothing when he knows every line and none is due', () => {
    const all = Object.fromEntries(['c1', 'c2', 'p1', 'p2', 'p3'].map((id) => [id, learned(id, day(1))]));
    expect(step(all, day(2))).toBeNull();
    expect(step(all, day(8))).toBe('ponziani p1 practise');
    expect(stepNow([], {}, day(1))).toBeNull();
  });
});
