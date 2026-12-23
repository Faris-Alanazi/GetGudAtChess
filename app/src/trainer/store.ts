// What the trainer remembers, on disk and in memory: every answer, the cards of what he missed, the days he finished before a
// day was 30 minutes, how the games on "Win it" ended, and what the engine has checked for him (server/vision/job.ts writes those: the safe
// rounds, and the won games that got away). Shown at once, saved right after; a failed save is told in `error` and never thrown.
import { create } from 'zustand';
import { db } from '../store/db';
import { useDays } from './days';
import { afterAnswer } from './memory';
import { SAFE_ROUNDS, SAFE_VERSION, type SafeCheck } from './safe';
import type { SafeRound, TrainerAnswer, TrainerCard } from './types';
import { WIN_CHECKS, WIN_RESULTS, type WinCheck, type WinResult } from './winit';

export const ANSWERS = 'trainer_answers';
export const CARDS = 'trainer_cards';
export const DOSES = 'trainer_sessions';

/** A finished daily round, from the days before a day was 30 minutes (days.ts keeps those of now). They stay done. */
export interface Dose { id: string; at: number; day: string }

interface TrainerStore {
  /** Oldest first. */
  answers: TrainerAnswer[];
  cards: Record<string, TrainerCard>;
  doses: Dose[];
  rounds: SafeRound[];
  wins: WinResult[];
  winChecks: WinCheck[];
  loaded: boolean;
  error?: string;
  load(): Promise<void>;
  /** Reads the safe rounds again: the background check has made new ones. */
  loadRounds(): Promise<void>;
  /** Reads the engine's looks at his won games again. */
  loadWinChecks(): Promise<void>;
  /** `memory`: the item can come back; `clean` says whether he knew it. */
  saveAnswer(a: TrainerAnswer, memory?: { id: string; kind: TrainerCard['kind']; clean: boolean }): Promise<void>;
  /** How a game on "Win it" stands; the same id again replaces it. */
  saveWin(r: WinResult): Promise<void>;
  /** Waits for every save on its way (`p` joins them: his own positions are saved elsewhere). */
  settled(): Promise<void>;
  waitFor(p: Promise<unknown>): void;
  /** Drop everything held in memory: "Delete everything" has just emptied the saved copy. */
  forget(): void;
}

let loading: Promise<void> | null = null;
// raised by forget(): a load that started before it must not bring anything back
let wave = 0;
const onTheirWay = new Set<Promise<unknown>>();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useTrainerStore = create<TrainerStore>()((set, get) => {
  /** Saves, and says in `error` when it did not work. */
  function save(work: () => Promise<unknown>): Promise<void> {
    const p = work().then(() => set({ error: undefined }), (e) => set({ error: message(e) }));
    get().waitFor(p);
    return p;
  }
  return {
    answers: [], cards: {}, doses: [], rounds: [], wins: [], winChecks: [], loaded: false,
    load() {
      loading ??= (async () => {
        const started = wave;
        try {
          const [answers, cards, doses, wins] = await Promise.all([
            db.getAll<TrainerAnswer>(ANSWERS), db.getAll<TrainerCard>(CARDS), db.getAll<Dose>(DOSES), db.getAll<WinResult>(WIN_RESULTS),
            get().loadRounds(), get().loadWinChecks(),
          ]);
          if (wave !== started) return set({ loaded: true });
          // anything answered while it was loading wins
          const known = new Set(get().answers.map((a) => a.id));
          set({
            answers: [...answers.filter((a) => !known.has(a.id)), ...get().answers].sort((a, b) => a.at - b.at),
            cards: { ...Object.fromEntries(cards.map((c) => [c.id, c])), ...get().cards },
            doses,
            wins: [...wins.filter((w) => !get().wins.some((x) => x.id === w.id)), ...get().wins],
            loaded: true,
          });
        } catch (e) {
          loading = null;
          set({ loaded: true, error: message(e) });
        }
      })();
      return loading;
    },
    async loadRounds() {
      const started = wave;
      const checks = await db.getAll<SafeCheck>(SAFE_ROUNDS);
      if (wave !== started) return;
      set({ rounds: checks.flatMap((c) => (c.version === SAFE_VERSION && c.round ? [c.round] : [])) });
    },
    async loadWinChecks() {
      const started = wave;
      const winChecks = await db.getAll<WinCheck>(WIN_CHECKS);
      if (wave === started) set({ winChecks });
    },
    saveAnswer(a, memory) {
      const had = memory && get().cards[memory.id];
      const card = memory ? afterAnswer(had, memory, memory.clean, a.at) : null;
      const cards = { ...get().cards };
      if (memory && card) cards[memory.id] = card;
      else if (memory) delete cards[memory.id];
      set({ answers: [...get().answers, a], cards });
      return save(async () => {
        await db.put(ANSWERS, a);
        if (card) await db.put(CARDS, card);
        else if (had) await db.remove(CARDS, had.id);
      });
    },
    saveWin(r) {
      set({ wins: [...get().wins.filter((w) => w.id !== r.id), r] });
      return save(() => db.put(WIN_RESULTS, r));
    },
    waitFor(p) {
      const kept = p.finally(() => onTheirWay.delete(kept)).catch(() => {});
      onTheirWay.add(kept);
    },
    async settled() {
      while (onTheirWay.size) await Promise.allSettled([...onTheirWay]);
    },
    forget() {
      wave++;
      set({ answers: [], cards: {}, doses: [], rounds: [], wins: [], winChecks: [], error: undefined });
      // the minutes of his days have a store of their own (they change every few seconds)
      useDays.getState().forget();
    },
  };
});
