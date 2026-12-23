// The analysis run lives here, outside any page, so it keeps going while the player visits other pages.
import { create } from 'zustand';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { budgetsFor, stampFor, type EngineChoice } from '../../engine/presets';
import { isAnalysed, recheckGames } from '../../engine/recheck';
import { readEngineSettings } from '../../engine/settings';
import { paceFor } from '../../engine/timing';
import { engineCountHere } from '../../engine/workers';
import { workerUrlFor } from '../../engine/files';
import { AnalysisRunner, type RunnerProgress } from '../../core';
import { useApp } from '../../store/useApp';
import { checkServer, isServerDown, onServerChange } from './serverHealth';
import { readRunMemo, writeRunMemo, type StartOptions } from './runMemo';

export type { StartOptions };

export type RunStatus = 'idle' | 'running' | 'paused' | 'finished' | 'stopped';
/** Why the run paused by itself: saving failed, the helper program stopped, or an engine did not start. */
export type RunProblem = 'save' | 'server' | 'engine';

/** No progress at all for this long while games are running = an engine is stuck. */
const STALL_MS = 90_000;

/** Remembers across a page refresh that a run was going, so it can carry on with the rest. */
const RESUME_KEY = 'cc-analysis-run';

function remember(on: boolean, run?: StartOptions): void {
  try {
    if (on) localStorage.setItem(RESUME_KEY, writeRunMemo(run ?? {}));
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    /* storage blocked: the run simply will not resume by itself */
  }
}
function wasRunning(): StartOptions | null {
  try {
    return readRunMemo(localStorage.getItem(RESUME_KEY));
  } catch {
    return null;
  }
}

/** Long runs rest the computer: 5 minutes after every hour of running. */
export const REST_PLAN = { everyMs: 60 * 60_000, forMs: 5 * 60_000 };

/** The rest a run takes with these settings: on unless he turned it off (Settings.analysisRest). */
export function restPlanFor(settings: { analysisRest?: boolean }): typeof REST_PLAN | undefined {
  return settings.analysisRest === false ? undefined : REST_PLAN;
}

/** Engines for a background run: few, so the computer stays free for the player. */
export const BACKGROUND_WORKERS = 2;

/** How many engines to run: 0 means automatic = every core but one; the full engine is also capped by memory. */
export function workerCount(setting: number, engine: EngineChoice['engine'] = 'lite'): number {
  return engineCountHere(engine, setting);
}

/** The engine, strength and grading lines in the settings now. */
export function chosenEngine(): EngineChoice {
  const s = readEngineSettings(useApp.getState().settings);
  return { engine: s.engine, strength: s.strength, lines: s.gradingLines };
}

export function maxCores(): number {
  return typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
}

/** Analysed with the current grading, whatever the engine or strength: it keeps its marks until a re-check. */
const isDone = (a: GameAnalysis | undefined) => isAnalysed(a);

/** Games that still need the engine, newest first. */
export function waitingGames(games: GameRecord[], analyses: Record<string, GameAnalysis>): GameRecord[] {
  return games.filter((g) => g.plyCount > 0 && !isDone(analyses[g.id])).sort((a, b) => b.playedAt - a.playedAt);
}

/** Games "Re-check all" would analyse again for the chosen engine and strength. */
export function recheckCount(games: GameRecord[], analyses: Record<string, GameAnalysis>, choice: EngineChoice): GameRecord[] {
  return recheckGames(games, analyses, stampFor(choice));
}

export function analysedCount(games: GameRecord[], analyses: Record<string, GameAnalysis>): number {
  return games.filter((g) => isDone(analyses[g.id])).length;
}

interface RunState {
  status: RunStatus;
  /** The run was started by the automatic game check. */
  background: boolean;
  progress: RunnerProgress | null;
  workers: number;
  errors: { gameId: string; message: string }[];
  problem: RunProblem | null;
  start(opts?: StartOptions): void;
  /** Analyse again every game whose stamp is not the chosen engine and strength. */
  recheckAll(): void;
  /** Analyse one game again with this engine and strength (the review's ⚙), with every engine on it. Not while
   *  another run is going: false then. */
  checkGame(id: string, choice: EngineChoice): boolean;
  /** After a problem: save what is waiting, then carry on. */
  continueRun(): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  /** After a page refresh: carry on if a run was going. */
  resumeAfterReload(): void;
}

let runner: AnalysisRunner | null = null;
/** What the current run was asked to do, when that is not "everything that waits". */
let currentRun: StartOptions | undefined;
/** Finished games that could not be saved yet. Saved first when the run continues. */
let unsaved: GameAnalysis[] = [];
let lastProgressAt = 0;
let lastPositions = -1;
let watchdog: number | null = null;

function stopWatchdog(): void {
  if (watchdog !== null) window.clearInterval(watchdog);
  watchdog = null;
}

export const useRun = create<RunState>()((set, get) => ({
  status: 'idle',
  background: false,
  progress: null,
  workers: 0,
  errors: [],
  problem: null,

  start(opts = {}) {
    const app = useApp.getState();
    const only = opts.only ? new Set(opts.only) : null;
    // the engine and strength are fixed for the whole run: a setting changed mid-run applies to the next run
    const choice = opts.choice ?? chosenEngine();
    const stamp = stampFor(choice);
    const todo = (opts.recheck ? recheckGames(app.games, app.analyses, stamp) : waitingGames(app.games, app.analyses))
      .filter((g) => !only || only.has(g.id));
    const background = !!opts.background;
    // a run remembers its engine and strength, and a run of chosen games (and every background run) its games,
    // so a refresh carries on with the same ones
    const memo: StartOptions = only || background ? { background, only: todo.map((g) => g.id), choice } : { choice };
    if (opts.recheck) memo.recheck = true;
    runner?.stop();
    stopWatchdog();
    if (!todo.length) {
      set({ status: 'finished', progress: null, problem: null, background });
      remember(false);
      return;
    }
    const workers = background
      ? Math.min(BACKGROUND_WORKERS, workerCount(app.settings.analysisWorkers, choice.engine))
      : workerCount(app.settings.analysisWorkers, choice.engine);
    const rest = restPlanFor(app.settings);
    // this computer's pace for the choice, so the time left shows from the start (engine/timing.ts)
    const pace = paceFor({
      saved: Object.values(app.analyses), engine: choice.engine, strength: choice.strength, stamp,
      engines: workers, autoEngines: workerCount(0, choice.engine), cores: maxCores(), rest,
    });
    const r = new AnalysisRunner({
      workers,
      workerUrl: workerUrlFor(choice.engine, false),
      budgets: budgetsFor(choice.strength, choice.lines),
      stamp,
      choice,
      msPerPosition: pace?.msPerPosition,
      rest,
      onGameDone: async (a) => {
        if (runner !== r) return;
        try {
          await useApp.getState().saveAnalysis(a);
        } catch {
          // stopped meanwhile (the player may have deleted everything): the game is not kept to be saved later
          if (runner !== r) return;
          unsaved.push(a);
          void checkServer();
          raise('save');
        }
      },
      onProgress: (p) => {
        if (runner !== r) return;
        if (p.positionsDone !== lastPositions || p.restingUntil) {
          lastPositions = p.positionsDone;
          lastProgressAt = Date.now();
        }
        const finished = p.done >= p.total && p.running.length === 0;
        if (finished && unsaved.length === 0) {
          remember(false);
          runner = null;
          stopWatchdog();
          set({ progress: p, status: 'finished' });
        } else if (finished) {
          set({ progress: p, status: 'paused' });
        } else {
          const st = get().status;
          set({ progress: p, status: st === 'stopped' ? st : p.paused ? 'paused' : 'running' });
        }
      },
      onError: (gameId, e) => {
        if (runner !== r) return;
        const message = e instanceof Error ? e.message : String(e);
        set({ errors: [...get().errors, { gameId, message }] });
        if (/engine error/i.test(message)) raise('engine');
      },
    });
    runner = r;
    lastProgressAt = Date.now();
    lastPositions = -1;
    set({ status: 'running', errors: [], workers, progress: null, problem: null, background });
    currentRun = memo;
    remember(true, memo);
    r.start(todo);
    // An engine that never starts (or stops answering) would otherwise look like a frozen page.
    watchdog = window.setInterval(() => {
      const st = get();
      if (runner !== r || st.problem || st.status !== 'running') return;
      // resting on purpose is not a stuck engine
      if (st.progress?.restingUntil) {
        lastProgressAt = Date.now();
        return;
      }
      if (Date.now() - lastProgressAt < STALL_MS) return;
      void checkServer().then((ok) => raise(ok ? 'engine' : 'server'));
    }, 15_000);
  },

  recheckAll() {
    get().start({ recheck: true });
  },

  checkGame(id, choice) {
    const st = get().status;
    if (runner && (st === 'running' || st === 'paused')) return false;
    get().start({ only: [id], recheck: true, choice });
    return true;
  },

  pause() {
    if (!runner) return;
    runner.pause();
    remember(false);
    set({ status: 'paused' });
  },

  resume() {
    if (!runner) return;
    runner.resume();
    remember(true, currentRun);
    set({ status: 'running' });
  },

  async continueRun() {
    set({ problem: null });
    while (unsaved.length) {
      const next = unsaved[0];
      try {
        await useApp.getState().saveAnalysis(next);
      } catch {
        if (get().status === 'stopped') return;
        void checkServer();
        set({ problem: 'save', status: 'paused' });
        return;
      }
      // stopped while saving (the player may have deleted everything): no new run starts
      if (get().status === 'stopped') return;
      unsaved.shift();
    }
    const p = get().progress;
    const stuck = Date.now() - lastProgressAt >= STALL_MS;
    if (!runner || stuck || (p && p.done >= p.total)) {
      get().start(currentRun);
      return;
    }
    lastProgressAt = Date.now();
    runner.resume();
    remember(true, currentRun);
    set({ status: 'running' });
  },

  stop() {
    const r = runner;
    runner = null;
    // games that could not be saved are dropped: they still wait, and the next run checks them again
    unsaved = [];
    stopWatchdog();
    r?.stop();
    remember(false);
    set({ status: 'stopped', problem: null });
  },

  resumeAfterReload() {
    const was = wasRunning();
    if (runner || !was) return;
    get().start(was);
  },
}));

/** Pause the run and ask the player to restart the helper (never a silent stall). Keeps "resume after refresh" on. */
function raise(kind: RunProblem): void {
  const st = useRun.getState();
  if (st.problem || !runner) return;
  runner.pause();
  useRun.setState({ problem: kind, status: 'paused' });
}

// The helper program stopped while a run is going: pause it with the same message.
if (typeof window !== 'undefined') {
  onServerChange(() => {
    const st = useRun.getState();
    if (isServerDown() && st.status === 'running') raise('server');
  });
}

/** Time left in words: "about 12 minutes". */
export function timeLeft(ms: number | undefined): string {
  if (ms === undefined || !isFinite(ms)) return 'time left shows after a few games are done';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'less than a minute left';
  if (min < 60) return `about ${min} minute${min === 1 ? '' : 's'} left`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `about ${h} hour${h === 1 ? '' : 's'}${m ? ` ${m} min` : ''} left`;
}
