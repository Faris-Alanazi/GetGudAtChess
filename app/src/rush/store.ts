// The saved rush runs (collection 'rush_runs'), newest first, and the puzzle pack once it is loaded.
import { create } from 'zustand';
import { db } from '../store/db';
import { loadPack } from './pack';
import type { RushPuzzle, RushRun } from './types';

export const RUSH_RUNS = 'rush_runs';

interface RushStore {
  runs: RushRun[];
  loaded: boolean;
  error?: string;
  pack: RushPuzzle[] | null;          // null until asked for
  load(): Promise<void>;
  loadPack(): Promise<void>;
  save(run: RushRun): Promise<void>;
  /** Drop the runs held in memory: "delete everything" has just emptied the saved ones. */
  forget(): void;
}

let loading: Promise<void> | null = null;
let packLoading: Promise<void> | null = null;
// raised by forget(): a load that started before it must not bring the runs back
let wave = 0;

export const useRush = create<RushStore>()((set, get) => ({
  runs: [],
  loaded: false,
  pack: null,
  load() {
    loading ??= (async () => {
      try {
        const started = wave;
        const runs = await db.getAll<RushRun>(RUSH_RUNS);
        if (wave !== started) return set({ loaded: true, error: undefined });
        set({ runs: runs.sort((a, b) => b.at - a.at), loaded: true, error: undefined });
      } catch (e) {
        loading = null;
        set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return loading;
  },
  loadPack() {
    packLoading ??= loadPack().then((pack) => set({ pack }));
    return packLoading;
  },
  async save(run) {
    // shown at once; the file store catches up
    set({ runs: [run, ...get().runs.filter((r) => r.id !== run.id)] });
    try {
      await db.put(RUSH_RUNS, run);
      set({ error: undefined });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },
  forget() {
    wave++;
    set({ runs: [], error: undefined });
  },
}));
