import { create } from 'zustand';
import type { Bookmark, CheckAttempt, Drill, DrillCheck, GameAnalysis, GameRecord, Mission, Settings, VisionAttempt, VisionCheckFile } from '../contracts/types';
import { drillsFromAnalysis } from '../core';
import { reconcileDrills } from '../core/drills';
import { db } from './db';
import { useCourse } from '../course/store';
import { useRush } from '../rush/store';
import { useTrainerStore } from '../trainer/store';
import { useLessons } from '../coach/brain/store';
import { defaultSettings, openSettings } from './defaults';
import { forgetAppNotes } from './wipe';
import { PAUSED_COLLECTION, type PausedGame } from '../ui/play/paused';

const byNewest = (a: GameRecord, b: GameRecord) => b.playedAt - a.playedAt;
const byLastPlayed = (a: PausedGame, b: PausedGame) => b.updatedAt - a.updatedAt;

/**
 * Paused games are saved after every move: one write at a time, in the order they were made, so an older save that is
 * slow never lands after a newer one. The whole chain counts as a save on its way for "Delete everything" (db.track).
 */
let pausedWrites: Promise<void> = Promise.resolve();
function inTurn(write: () => Promise<void>): Promise<void> {
  const next = pausedWrites.then(write);
  pausedWrites = next.catch(() => {});
  return db.track(next);
}
/**
 * Every save of a paused game carries a number that only grows (it starts from the clock, so it grows across reloads
 * too). The save made when the page is hidden or closed jumps the line; a save still waiting behind a slow one is then
 * skipped, and the app's server ignores a save older than the copy on disk (server/fileStore.ts writeRecord). An
 * older save could else land last and bring back the clocks of a few seconds before.
 */
let lastRev = 0;
const nextRev = () => (lastRev = Math.max(Date.now(), lastRev + 1));
/** Per paused game, the number of the newest save made in this page. */
const newestRev = new Map<string, number>();

/**
 * A removed paused game (finished, resigned or deleted) leaves a small marker with the highest number instead of its
 * file, so a save still on its way, or one from another tab that still has the game open, is ignored by the app's
 * server and the game cannot come back as "Paused".
 */
export const GONE_REV = Number.MAX_SAFE_INTEGER;
export interface PausedMarker { id: string; rev: number; gone: true }
const isMarker = (p: PausedGame | PausedMarker): p is PausedMarker => (p as PausedMarker).gone === true;
/** Why a game open in this tab is no longer played here: ended (finished or resigned) or deleted in another tab. */
export type GoneWhy = 'over' | 'deleted' | 'wiped';
/** Games started before "Delete everything" (here or in another tab) are never saved again. */
let wipedAt = 0;

/** News between the app's tabs: a paused game is gone, or everything was deleted. */
type TabNews = { gone: string; why: 'over' | 'deleted' } | { wiped: number };
const tabs: BroadcastChannel | null = typeof BroadcastChannel === 'function' ? new BroadcastChannel('paused-games') : null;
// (Node, in the tests, would otherwise wait for this channel before it ends)
(tabs as unknown as { unref?: () => void } | null)?.unref?.();
const tell = (news: TabNews) => {
  try {
    tabs?.postMessage(news);
  } catch {
    /* no other tab to tell */
  }
};

interface AppState {
  ready: boolean;
  loadError?: string;
  settings: Settings;
  games: GameRecord[];
  analyses: Record<string, GameAnalysis>;
  drills: Drill[];
  checkAttempts: CheckAttempt[];
  /** Board-vision practice: one record per look at one move, oldest first. */
  visionAttempts: VisionAttempt[];
  /** Positions the player saved to look at later, newest first. */
  bookmarks: Bookmark[];
  /** The missions he had, newest first (eval/mission.ts). */
  missions: Mission[];
  /** The engine's check of look 2 (what is in danger), per game id (server/vision/job.ts). */
  visionChecks: Record<string, VisionCheckFile>;
  /** The engine's deeper check of every mistake position, per drill id (server/vision/job.ts). */
  drillChecks: Record<string, DrillCheck>;
  /** Games against the bot that are not over (saved after every move), last played first: "Paused" in My games. */
  paused: PausedGame[];
  /** Paused games another tab ended or deleted while this tab had them: the Play page stops such a game and says so. */
  goneElsewhere: Record<string, 'over' | 'deleted'>;
  /** When "Delete everything" was done in another tab (0: never): a game started before it is no longer played here. */
  wipedElsewhere: number;
  /** Raised by "Delete everything": work that began before it writes nothing more. */
  era: number;
  init(): Promise<void>;
  refreshVisionChecks(): Promise<void>;
  saveSettings(p: Partial<Settings>): Promise<void>;
  addGames(g: GameRecord[]): Promise<number>;
  /** Games already saved, newer facts from chess.com (its own accuracy): only fills what is missing. */
  fillGames(g: GameRecord[]): Promise<number>;
  saveAnalysis(a: GameAnalysis): Promise<void>;
  saveDrill(d: Drill): Promise<void>;
  saveCheckAttempts(a: CheckAttempt[]): Promise<void>;
  saveVisionAttempts(a: VisionAttempt[]): Promise<void>;
  saveBookmark(b: Bookmark): Promise<void>;
  removeBookmark(id: string): Promise<void>;
  saveMission(m: Mission): Promise<void>;
  /** Saves a game that is not over (after every move, and when the page is left: `keepalive`). */
  savePaused(p: PausedGame, o?: { keepalive?: boolean }): Promise<void>;
  /** A paused game is gone: `over` (finished or resigned: it is in the games now) or `deleted` (the default). */
  removePaused(id: string, why?: 'over' | 'deleted'): Promise<void>;
  /**
   * The game was taken back to its first position: it is the same as a new game, so its paused copy is put aside (a
   * marker with an ordinary number, which the next save replaces once he plays on).
   */
  unsavePaused(id: string): Promise<void>;
  resetAll(): Promise<void>;
}

let initPromise: Promise<void> | null = null;

export const useApp = create<AppState>()((set, get) => ({
  ready: false,
  settings: defaultSettings(),
  games: [],
  analyses: {},
  drills: [],
  checkAttempts: [],
  visionAttempts: [],
  bookmarks: [],
  missions: [],
  visionChecks: {},
  drillChecks: {},
  paused: [],
  goneElsewhere: {},
  wipedElsewhere: 0,
  era: 0,

  init() {
    if (!initPromise) {
      initPromise = (async () => {
        try {
          const [games, analyses, drills, kv, checkAttempts, bookmarks, visionAttempts, visionChecks, drillChecks, paused, missions] = await Promise.all([
            db.getAll<GameRecord>('games'),
            db.getAll<GameAnalysis>('analyses'),
            db.getAll<Drill>('drills'),
            db.getAll<{ id: string }>('kv'),
            db.getAll<CheckAttempt>('check_attempts'),
            db.getAll<Bookmark>('bookmarks').catch(() => [] as Bookmark[]),
            db.getAll<VisionAttempt>('vision_attempts').catch(() => [] as VisionAttempt[]),
            db.getAll<VisionCheckFile>('vision_checks').catch(() => [] as VisionCheckFile[]),
            db.getAll<DrillCheck>('drill_checks').catch(() => [] as DrillCheck[]),
            db.getAll<PausedGame | PausedMarker>(PAUSED_COLLECTION).catch(() => [] as (PausedGame | PausedMarker)[]),
            db.getAll<Mission>('missions').catch(() => [] as Mission[]),
          ]);
          const { settings, moved } = openSettings(kv.find((r) => r.id === 'settings') as Partial<Settings> | undefined);
          // once: the old goal for blitz and rapid together became a goal for each. Saved before the pages open, so no
          // other save of the settings can cross it.
          if (moved) await db.put('kv', settings).catch(() => {});
          // removed games leave a marker (never shown): this page never saves them again either
          for (const p of paused) if (isMarker(p)) newestRev.set(p.id, GONE_REV);
          const map: Record<string, GameAnalysis> = {};
          for (const a of analyses) map[a.gameId ?? a.id] = a;
          set({
            ready: true,
            loadError: undefined,
            settings,
            games: games.sort(byNewest),
            analyses: map,
            drills,
            checkAttempts: checkAttempts.sort((a, b) => a.at - b.at),
            visionAttempts: visionAttempts.sort((a, b) => a.at - b.at),
            bookmarks: bookmarks.sort((a, b) => b.createdAt - a.createdAt),
            missions: missions.sort((a, b) => b.from - a.from),
            visionChecks: Object.fromEntries(visionChecks.map((c) => [c.id, c])),
            drillChecks: Object.fromEntries(drillChecks.map((c) => [c.id, c])),
            paused: paused.filter((p): p is PausedGame => !isMarker(p)).sort(byLastPlayed),
          });
        } catch (e) {
          initPromise = null;
          set({ ready: true, loadError: e instanceof Error ? e.message : String(e) });
        }
      })();
    }
    return initPromise;
  },

  async saveSettings(p) {
    const settings: Settings = { ...get().settings, ...p, id: 'settings' };
    set({ settings });
    await db.put('kv', settings);
  },

  async addGames(g) {
    const known = new Set(get().games.map((x) => x.id));
    const fresh: GameRecord[] = [];
    for (const x of g) {
      if (!known.has(x.id)) {
        known.add(x.id);
        fresh.push(x);
      }
    }
    if (!fresh.length) return 0;
    await db.putMany('games', fresh);
    set({ games: [...get().games, ...fresh].sort(byNewest) });
    return fresh.length;
  },

  async fillGames(g) {
    const byId = new Map(get().games.map((x) => [x.id, x]));
    const changed: GameRecord[] = [];
    for (const x of g) {
      const old = byId.get(x.id);
      if (old && x.chesscomAccuracy && !old.chesscomAccuracy) {
        const next = { ...old, chesscomAccuracy: x.chesscomAccuracy };
        byId.set(x.id, next);
        changed.push(next);
      }
    }
    if (!changed.length) return 0;
    await db.putMany('games', changed);
    set({ games: [...byId.values()].sort(byNewest) });
    return changed.length;
  },

  saveAnalysis(a) {
    // two steps that "Delete everything" must wait for as one: the analysis, then its mistake positions
    return db.track((async () => {
      await db.put('analyses', a);
      const now = Date.now();
      // a position the coach saved at the same move ("coach:<game>:<ply>") is not made a second time
      const existing = new Set(get().drills.flatMap((d) => [d.id, d.id.replace(/^coach:/, '')]));
      const fresh = drillsFromAnalysis(a, now).filter((d) => !existing.has(d.id));
      // the positions already made follow the new list of costly moves: retired, back, or a new answer (never deleted)
      const { changed, newAnswer } = reconcileDrills(a, get().drills, now);
      if (fresh.length || changed.length) await db.putMany('drills', [...changed, ...fresh]);
      // a new answer needs the engine's deeper check again: its old check is marked out of date, as an older version is
      const checks = get().drillChecks;
      const stale = newAnswer.filter((id) => checks[id]).map((id) => ({ ...checks[id], version: 0 }));
      for (const c of stale) await db.put('drill_checks', c);
      const byId = new Map(changed.map((d) => [d.id, d]));
      set({
        analyses: { ...get().analyses, [a.gameId]: a },
        drills: [...get().drills.map((d) => byId.get(d.id) ?? d), ...fresh],
        ...(stale.length ? { drillChecks: { ...get().drillChecks, ...Object.fromEntries(stale.map((c) => [c.id, c])) } } : {}),
      });
    })());
  },

  async saveDrill(d) {
    await db.put('drills', d);
    const drills = get().drills.slice();
    const i = drills.findIndex((x) => x.id === d.id);
    if (i >= 0) drills[i] = d;
    else drills.push(d);
    set({ drills });
  },

  async saveCheckAttempts(a) {
    if (!a.length) return;
    await db.putMany('check_attempts', a);
    const known = new Set(a.map((x) => x.id));
    set({ checkAttempts: [...get().checkAttempts.filter((x) => !known.has(x.id)), ...a] });
  },

  async saveVisionAttempts(a) {
    if (!a.length) return;
    await db.putMany('vision_attempts', a);
    const known = new Set(a.map((x) => x.id));
    set({ visionAttempts: [...get().visionAttempts.filter((x) => !known.has(x.id)), ...a].sort((x, y) => x.at - y.at) });
  },

  async refreshVisionChecks() {
    const [list, drillList] = await Promise.all([
      db.getAll<VisionCheckFile>('vision_checks').catch(() => [] as VisionCheckFile[]),
      db.getAll<DrillCheck>('drill_checks').catch(() => [] as DrillCheck[]),
    ]);
    set({ visionChecks: Object.fromEntries(list.map((c) => [c.id, c])), drillChecks: Object.fromEntries(drillList.map((c) => [c.id, c])) });
  },

  async saveBookmark(b) {
    set({ bookmarks: [b, ...get().bookmarks.filter((x) => x.id !== b.id)].sort((x, y) => y.createdAt - x.createdAt) });
    await db.put('bookmarks', b);
  },

  async removeBookmark(id) {
    set({ bookmarks: get().bookmarks.filter((x) => x.id !== id) });
    await db.remove('bookmarks', id);
  },

  async saveMission(m) {
    set({ missions: [m, ...get().missions.filter((x) => x.id !== m.id)].sort((a, b) => b.from - a.from) });
    await db.put('missions', m);
  },

  savePaused(p, o) {
    // a game removed here or in another tab, or started before "Delete everything": never saved again
    if (newestRev.get(p.id) === GONE_REV || p.startedAt <= wipedAt) return Promise.resolve();
    const rev = nextRev();
    const q: PausedGame = { ...p, rev };
    newestRev.set(p.id, rev);
    set({ paused: [q, ...get().paused.filter((x) => x.id !== p.id)].sort(byLastPlayed) });
    if (o?.keepalive) {
      // The page may be closing: this save goes out at once (code waiting for the earlier saves would never run once
      // the page is gone). It holds the newest state; later writes still wait for it.
      const now = db.put(PAUSED_COLLECTION, q, o);
      return inTurn(() => now);
    }
    // a newer save of this game was made while this one waited in line: it holds everything this one has
    return inTurn(() => ((newestRev.get(p.id) ?? 0) > rev ? Promise.resolve() : db.put(PAUSED_COLLECTION, q)));
  },

  removePaused(id, why = 'deleted') {
    newestRev.set(id, GONE_REV);
    set({ paused: get().paused.filter((x) => x.id !== id) });
    const marker: PausedMarker = { id, rev: GONE_REV, gone: true };
    return inTurn(() => db.put(PAUSED_COLLECTION, marker)).then(() => tell({ gone: id, why }));
  },

  unsavePaused(id) {
    if (newestRev.get(id) === GONE_REV || !get().paused.some((x) => x.id === id)) return Promise.resolve();
    const rev = nextRev();
    newestRev.set(id, rev);
    set({ paused: get().paused.filter((x) => x.id !== id) });
    const aside: PausedMarker = { id, rev, gone: true };
    return inTurn(() => ((newestRev.get(id) ?? 0) > rev ? Promise.resolve() : db.put(PAUSED_COLLECTION, aside)));
  },

  async resetAll() {
    // first of all: work still running (a check for new games, the recount) stops before its next write
    set({ era: get().era + 1 });
    // a save already on its way (a game the check just finished) lands first, or it would come back after the delete
    await db.settle();
    // everything that is saved, the coach's talks and notes too: the helper clears every kind it finds
    await db.clearAll();
    wipedAt = Date.now();
    tell({ wiped: wipedAt });
    try {
      forgetAppNotes(localStorage);
    } catch {
      /* the browser blocks its storage: there is nothing of ours in it then */
    }
    set({ settings: defaultSettings(), games: [], analyses: {}, drills: [], checkAttempts: [], visionAttempts: [], visionChecks: {}, drillChecks: {}, bookmarks: [], missions: [], paused: [] });
    // the puzzle runs, the lesson progress and the trainer's answers live in stores of their own: empty those too, or
    // the Train page would keep showing them until the page is loaded again
    useRush.getState().forget();
    useCourse.getState().forget();
    useTrainerStore.getState().forget();
    useLessons.getState().forget();
  },
}));

// Another tab removed a paused game, or deleted everything: this tab drops it from its list, never saves it again, and
// the Play page stops it if it is open here.
tabs?.addEventListener('message', (e: MessageEvent<TabNews>) => {
  const news = e.data;
  if (!news || typeof news !== 'object') return;
  if ('gone' in news && typeof news.gone === 'string') {
    newestRev.set(news.gone, GONE_REV);
    useApp.setState((s) => ({
      paused: s.paused.filter((x) => x.id !== news.gone),
      goneElsewhere: { ...s.goneElsewhere, [news.gone]: news.why === 'over' ? 'over' : 'deleted' },
    }));
  } else if ('wiped' in news && typeof news.wiped === 'number') {
    wipedAt = Math.max(wipedAt, news.wiped);
    useApp.setState({ paused: [], wipedElsewhere: news.wiped });
  }
});

/** For the tests: forget what this page remembers of paused games' saves (numbers, removed games, the last wipe). */
export function forgetPausedMemory(): void {
  newestRev.clear();
  lastRev = 0;
  wipedAt = 0;
}

/** Changes when everything is deleted: long work remembers it at its start and stops once it differs. */
export const dataEra = () => useApp.getState().era;
