// Saved progress of the openings course (collection `course_progress`), in a small store of its own.
import { create } from 'zustand';
import { db } from '../store/db';
import { gradeRun } from './trainer';
import type { CourseProgress } from './types';

export const COURSE_COLLECTION = 'course_progress';

interface CourseState {
  progress: Record<string, CourseProgress>;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  load(): Promise<void>;
  /** The player opened the lesson. */
  markSeen(id: string, now?: number): Promise<void>;
  /** A practise run is over; returns the new progress. */
  finishRun(id: string, slips: number, now?: number): Promise<CourseProgress>;
  /** Drop the progress held in memory: "delete everything" has just emptied the saved one. */
  forget(): void;
}

// raised by forget(): a load that started before it must not bring the progress back
let wave = 0;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useCourse = create<CourseState>((set, get) => {
  async function save(p: CourseProgress) {
    set((s) => ({ progress: { ...s.progress, [p.id]: p } }));
    try {
      await db.put(COURSE_COLLECTION, p);
      set({ error: null });
    } catch (e) {
      set({ error: message(e) });
    }
  }
  return {
    progress: {},
    loaded: false,
    loading: false,
    error: null,
    async load() {
      if (get().loading) return;
      set({ loading: true });
      try {
        const started = wave;
        const all = await db.getAll<CourseProgress>(COURSE_COLLECTION);
        if (wave !== started) return set({ loaded: true, loading: false, error: null });
        const progress: Record<string, CourseProgress> = {};
        for (const p of all) progress[p.id] = p;
        // anything saved meanwhile in this session wins
        set((s) => ({ progress: { ...progress, ...s.progress }, loaded: true, loading: false, error: null }));
      } catch (e) {
        set({ loaded: true, loading: false, error: message(e) });
      }
    },
    async markSeen(id, now = Date.now()) {
      const p = get().progress[id];
      if (p?.seenAt !== undefined) return;
      await save({ ...(p ?? { id, attempts: 0, cleanRuns: 0, slips: 0 }), id, seenAt: now });
    },
    async finishRun(id, slips, now = Date.now()) {
      const p = gradeRun(get().progress[id], id, slips, now);
      await save(p);
      return p;
    },
    forget() {
      wave++;
      set({ progress: {}, error: null });
    },
  };
});
