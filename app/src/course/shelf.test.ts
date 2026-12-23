import { describe, expect, it } from 'vitest';
import { begun, lineAfter, nextStep, shelf, shelfName, topOf } from './shelf';
import { LEARNED_AFTER, gradeRun } from './trainer';
import type { CourseProgress, OpeningDef } from './types';

const def = (id: string, lines: string[], main = false, traps: string[] = []) =>
  ({ id, main, lines: lines.map((l) => ({ id: l })), traps: traps.map((t) => ({ id: t })) }) as unknown as OpeningDef;
const CARO = def('caro-kann', ['c1', 'c2', 'c3'], true);
const PONZIANI = def('ponziani', ['p1', 'p2'], true);
const SLAV = def('slav', ['s1'], false, ['net']);
const VIENNA = def('vienna', ['v1']);
const ALL = [CARO, SLAV, PONZIANI, VIENNA];

const day = (n: number) => new Date(2027, 2, n, 12).getTime();
const learned = (id: string, when: number): CourseProgress => {
  let p: CourseProgress | undefined;
  for (let i = 0; i < LEARNED_AFTER; i++) p = gradeRun(p, id, 0, when);
  return p!;
};
const seen = (id: string, seenAt = 1): CourseProgress => ({ id, attempts: 0, cleanRuns: 0, slips: 0, seenAt });

describe('his openings', () => {
  it('are called his only once he has begun one', () => {
    expect(shelfName(ALL, {})).toBe('Start with these');
    expect(shelfName(ALL, { v1: seen('v1') })).toBe('Your openings');
  });

  it('are the two the course begins with, and those he has begun, the latest first', () => {
    expect(shelf(ALL, {}).map((o) => o.id)).toEqual(['caro-kann', 'ponziani']);
    expect(shelf(ALL, { v1: seen('v1', 5), s1: seen('s1', 9) }).map((o) => o.id)).toEqual(['caro-kann', 'ponziani', 'slav', 'vienna']);
  });

  it('a trap he played begins an opening too; progress of an opening that left the course does not count', () => {
    expect(begun(SLAV, { 'trap-net': seen('trap-net') })).toBe(true);
    expect(begun(SLAV, { 'london-d5': seen('london-d5') })).toBe(false);
  });
});

describe('what to do next in an opening', () => {
  it('nothing begun: learn its first line', () => {
    expect(nextStep(CARO, ['c2', 'c1', 'c3'], {}, day(1))).toEqual({ kind: 'learn', lineId: 'c2', count: 3 });
  });
  it('a line he looked at, or began to practise: practise it', () => {
    expect(nextStep(CARO, ['c1', 'c2', 'c3'], { c2: seen('c2') }, day(1))).toEqual({ kind: 'practise', lineId: 'c2', count: 1 });
    const p = { c2: seen('c2'), c3: gradeRun(undefined, 'c3', 0, day(1)) };
    expect(nextStep(CARO, ['c1', 'c2', 'c3'], p, day(1))).toEqual({ kind: 'practise', lineId: 'c3', count: 2 });
  });
  it('learned lines whose day has come go first', () => {
    const p = { c1: learned('c1', day(1)), c2: gradeRun(undefined, 'c2', 0, day(9)) };
    expect(nextStep(CARO, ['c1', 'c2', 'c3'], p, day(5))).toMatchObject({ kind: 'practise', lineId: 'c2' });
    expect(nextStep(CARO, ['c1', 'c2', 'c3'], p, day(9))).toEqual({ kind: 'refresh', lineId: 'c1', count: 1 });
  });
  it('everything learned: Mixed keeps it fresh', () => {
    const p = { p1: learned('p1', day(1)), p2: learned('p2', day(2)) };
    expect(nextStep(PONZIANI, ['p1', 'p2'], p, day(3))).toEqual({ kind: 'mixed', lineId: 'p1', count: 2 });
  });
});

describe('the line after a run', () => {
  const ids = ['c1', 'c2', 'c3'];
  it('is one to refresh or begun, to practise; else a new one, to learn first', () => {
    expect(lineAfter(ids, 'c1', { c3: gradeRun(undefined, 'c3', 1, day(1)) }, day(1))).toEqual({ lineId: 'c3', how: 'practise' });
    expect(lineAfter(ids, 'c1', { c2: seen('c2') }, day(1))).toEqual({ lineId: 'c2', how: 'practise' });
    expect(lineAfter(ids, 'c1', {}, day(1))).toEqual({ lineId: 'c2', how: 'learn' });
  });
  it('is none when he knows all the others', () => {
    const p = { c2: learned('c2', day(1)), c3: learned('c3', day(1)) };
    expect(lineAfter(ids, 'c1', p, day(2))).toBeNull();
    expect(lineAfter(['c1'], 'c1', {}, day(2))).toBeNull();
    expect(lineAfter(ids, 'c1', p, day(9))).toEqual({ lineId: 'c2', how: 'practise' });
  });
});

describe('the one thing to do now', () => {
  const step = (kind: 'refresh' | 'practise' | 'learn' | 'mixed', count: number) => ({ kind, count, lineId: '' });
  it('is what is due, then what is begun, then something new; the larger pile, then the opening shown first', () => {
    expect(topOf([step('learn', 9), step('refresh', 1), step('refresh', 3)])).toBe(2);
    expect(topOf([step('learn', 9), step('practise', 1)])).toBe(1);
    expect(topOf([step('mixed', 9), step('learn', 1), step('learn', 1)])).toBe(1);
    expect(topOf([])).toBe(-1);
  });
});
