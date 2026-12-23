import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: { c: string; v: { id: string } }[] = [];
vi.mock('../store/db', () => ({
  db: {
    getAll: vi.fn(async (c: string) => (c === 'course_progress' ? [{ id: 'london-d5', attempts: 1, cleanRuns: 1, slips: 0 }] : [])),
    put: vi.fn(async (c: string, v: { id: string }) => { saved.push({ c, v }); }),
  },
}));

import { db } from '../store/db';
import { useCourse } from './store';
import { LEARNED_AFTER } from './trainer';

describe('course store', () => {
  beforeEach(() => {
    saved.length = 0;
    useCourse.setState({ progress: {}, loaded: false, loading: false, error: null });
  });

  it('loads from the collection course_progress', async () => {
    await useCourse.getState().load();
    expect(useCourse.getState().loaded).toBe(true);
    expect(useCourse.getState().progress['london-d5']?.cleanRuns).toBe(1);
  });

  it('saves every finished run into course_progress', async () => {
    await useCourse.getState().load();
    for (let i = 1; i < LEARNED_AFTER; i++) await useCourse.getState().finishRun('london-d5', 0, 100 + i);
    const p = useCourse.getState().progress['london-d5'];
    expect(p.cleanRuns).toBe(LEARNED_AFTER);
    expect(p.learnedAt).toBe(100 + LEARNED_AFTER - 1);
    expect(saved.every((s) => s.c === 'course_progress')).toBe(true);
    expect(saved.at(-1)?.v).toEqual(p);
  });

  it('marks a lesson as seen once', async () => {
    await useCourse.getState().markSeen('caro-d4', 5);
    await useCourse.getState().markSeen('caro-d4', 9);
    expect(saved).toHaveLength(1);
    expect(useCourse.getState().progress['caro-d4']).toMatchObject({ id: 'caro-d4', seenAt: 5, attempts: 0 });
  });

  it('forget drops what is held in memory (after "delete everything" in Settings)', async () => {
    await useCourse.getState().load();
    expect(Object.keys(useCourse.getState().progress)).toEqual(['london-d5']);
    useCourse.getState().forget();
    expect(useCourse.getState().progress).toEqual({});
    expect(useCourse.getState().loaded).toBe(true);
  });

  it('a load that was on its way when everything was deleted does not bring the progress back', async () => {
    let answer: (all: unknown) => void = () => {};
    vi.mocked(db.getAll).mockImplementationOnce(() => new Promise((r) => { answer = r; }) as never);
    const loading = useCourse.getState().load();
    useCourse.getState().forget();
    answer([{ id: 'london-d5', attempts: 1, cleanRuns: 1, slips: 0 }]);
    await loading;
    expect(useCourse.getState().progress).toEqual({});
  });
});
