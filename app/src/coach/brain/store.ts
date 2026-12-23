// The lessons he has had, one record per game (collection `coach_lessons`): how each moment went and what he was thinking.
// A lesson done again replaces the first one. Shown at once, saved right after; a failed save is told in `error`.
import { create } from 'zustand';
import type { SpotId } from '../../contracts/types';
import { db } from '../../store/db';
import type { Thinking } from './judge';
import type { Lesson, Run } from './lesson';
import { momentId, type MomentKind } from './moments';
import type { Mind, Style } from './talk';

export const LESSONS = 'coach_lessons';

export interface LessonRun {
  ply: number;
  kind: MomentKind;
  spot?: SpotId;
  mind?: Mind;
  /** The same in his own words, when he said it: the coach reads them again before the next talk. */
  words?: string;
  thinking?: Thinking;
  found?: Run['found'];
  tries: number;
  hint: boolean;
  /** "Test me": how many of the changed positions he judged right. */
  tests?: { right: number; of: number };
}
export interface LessonRecord {
  /** The game's id. */
  id: string;
  gameId: string;
  at: number;
  style: Style;
  /** He went through to the end. */
  done: boolean;
  runs: LessonRun[];
  /** "One more like it": the positions from other games he was shown here ("game:ply"). */
  more?: string[];
}

/**
 * What is kept of a lesson: the moments he has worked on so far. The extra ones are practice, not part of it: only that he
 * has seen them. `old`: the record of an earlier lesson about the same game.
 */
export function recordOf(l: Lesson, gameId: string, style: Style, at: number, old?: LessonRecord): LessonRecord {
  const runs = l.moments.flatMap((m, k) => {
    const r = l.runs[k];
    if (r.extra || (!r.found && !r.mind)) return [];
    return [{
      ply: m.ply, kind: m.kind, ...(m.spot ? { spot: m.spot } : {}), ...(r.mind ? { mind: r.mind } : {}), ...(r.words ? { words: r.words } : {}), ...(r.thinking ? { thinking: r.thinking } : {}),
      ...(r.found ? { found: r.found } : {}), tries: r.tries.length, hint: r.hint, ...(r.tests ? { tests: r.tests } : {}),
    }];
  });
  const more = [...new Set([...(old?.more ?? []), ...l.moments.filter((_, k) => l.runs[k].extra).map(momentId)])];
  return { id: gameId, gameId, at, style, done: l.over, runs, ...(more.length ? { more } : {}) };
}

/** Every position the coach has already gone through with him. */
export const seenBefore = (records: readonly LessonRecord[]): Set<string> =>
  new Set(records.flatMap((r) => [...r.runs.map((x) => momentId({ gameId: r.gameId, ply: x.ply })), ...(r.more ?? [])]));

interface LessonStore {
  lessons: LessonRecord[];
  loaded: boolean;
  error?: string;
  load(): Promise<void>;
  save(r: LessonRecord): Promise<void>;
  /** Drop everything held in memory: "Delete everything" has just emptied the saved copy. */
  forget(): void;
}

let loading: Promise<void> | null = null;
let wave = 0;
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const useLessons = create<LessonStore>()((set, get) => ({
  lessons: [], loaded: false,
  load() {
    loading ??= (async () => {
      const started = wave;
      try {
        const saved = await db.getAll<LessonRecord>(LESSONS);
        if (wave !== started) return set({ loaded: true });
        // a lesson finished while it was loading wins
        const now = new Set(get().lessons.map((x) => x.id));
        set({ lessons: [...saved.filter((x) => !now.has(x.id)), ...get().lessons].sort((a, b) => a.at - b.at), loaded: true });
      } catch (e) {
        loading = null;
        set({ loaded: true, error: message(e) });
      }
    })();
    return loading;
  },
  async save(r) {
    set({ lessons: [...get().lessons.filter((x) => x.id !== r.id), r] });
    try {
      await db.put(LESSONS, r);
      set({ error: undefined });
    } catch (e) {
      set({ error: message(e) });
    }
  },
  forget() {
    wave++;
    loading = null;
    set({ lessons: [], loaded: false, error: undefined });
  },
}));
