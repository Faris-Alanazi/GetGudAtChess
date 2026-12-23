// How long he trained on each day and which parts he finished (collection `train_days`, one record a day; the rules are in
// day.ts). ui/train/day/clock.ts brings the time. It shows at once and is saved every quarter of a minute, when a part is
// over and when he leaves; a failed save is told in `error`, never thrown, and tried again with the next one.
import { create } from 'zustand';
import { db } from '../store/db';
import { dayNow, emptyDay, joined, withDone, withSkipped, withTime, type DayPart, type TimePart, type TrainDay } from './day';

const TRAIN_DAYS = 'train_days';
/** Saved after this much more time (ms). */
const SAVE_EVERY = 15_000;

interface DaysStore {
  days: Record<string, TrainDay>;
  loaded: boolean;
  error?: string;
  load(): Promise<void>;
  /** Reads the saved days again: another window may have gone on with this one. */
  refresh(): Promise<void>;
  /** Time he trained until now. */
  add(part: TimePart, ms: number): void;
  /** He went through a part to its end. */
  finish(part: DayPart): void;
  /** He does not want this part today. */
  skip(part: DayPart): void;
  /** Saves what is new. `leaving`: the page is closing. */
  save(leaving?: boolean): void;
  /** Drop everything held in memory: "Delete everything" has just emptied the saved copy. */
  forget(): void;
}

type Change = (d: TrainDay) => TrainDay;

let loading: Promise<void> | null = null;
// raised by forget(): a load that started before it must not bring anything back
let wave = 0;
/** What happened before the saved copy was read: done again on top of it. */
let early: { at: number; change: Change }[] = [];
/** The days with something new, and how much time that is. */
const unsaved = new Set<string>();
let newTime = 0;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useDays = create<DaysStore>()((set, get) => {
  function change(f: Change): void {
    const at = Date.now();
    const id = dayNow(get().days, at);
    if (!get().loaded) early.push({ at, change: f });
    const was = get().days[id] ?? emptyDay(id);
    const next = f(was);
    if (next === was) return;
    unsaved.add(id);
    set({ days: { ...get().days, [id]: next } });
  }
  return {
    days: {}, loaded: false,
    load() {
      loading ??= (async () => {
        const started = wave;
        try {
          const saved = await db.getAll<TrainDay>(TRAIN_DAYS);
          if (wave !== started) return set({ loaded: true });
          const days = Object.fromEntries(saved.map((d) => [d.id, d]));
          for (const e of early) {
            const id = dayNow(days, e.at);
            days[id] = e.change(days[id] ?? emptyDay(id));
            unsaved.add(id);
          }
          early = [];
          set({ days, loaded: true });
          get().save();
        } catch (e) {
          // the page goes on without them; the next focus reads them again, and `rev` keeps a longer saved day from being overwritten
          loading = null;
          early = [];
          set({ loaded: true, error: message(e) });
        }
      })();
      return loading;
    },
    async refresh() {
      if (!get().loaded) return get().load();
      const started = wave;
      try {
        const saved = await db.getAll<TrainDay>(TRAIN_DAYS);
        if (wave !== started) return;
        const days = { ...get().days };
        for (const d of saved) days[d.id] = days[d.id] ? joined(days[d.id], d) : d;
        set({ days });
      } catch { /* what is in memory still stands */ }
    },
    add(part, ms) {
      const now = Date.now();
      change((d) => withTime(d, part, ms, now));
      newTime += ms;
      if (newTime >= SAVE_EVERY) get().save();
    },
    finish(part) {
      change((d) => withDone(d, part));
      get().save();
    },
    skip(part) {
      change((d) => withSkipped(d, part));
      get().save();
    },
    save(leaving = false) {
      // before the saved copy is read a save would write over it
      if (!get().loaded) return;
      newTime = 0;
      for (const id of [...unsaved]) {
        unsaved.delete(id);
        const d = get().days[id];
        // `rev`: the file store drops an older copy that arrives late (server/fileStore.ts)
        if (d) void db.put(TRAIN_DAYS, { ...d, rev: Math.round(d.ms) }, leaving ? { keepalive: true } : undefined)
          .then(() => set({ error: undefined }), (e) => { unsaved.add(id); set({ error: message(e) }); });
      }
    },
    forget() {
      wave++;
      early = [];
      unsaved.clear();
      newTime = 0;
      set({ days: {}, error: undefined });
    },
  };
});
