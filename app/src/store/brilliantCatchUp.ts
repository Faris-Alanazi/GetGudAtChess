// Once, in the background: the deep Brilliant check (core/brilliant.ts) for saved games that were analysed before it
// existed. Only the moves the Brilliant rule picks are searched again (10 million nodes, with the engine the game was
// analysed with); a game analysed at Maximum needs no engine at all, because its own second look was already deeper.
// A game is never analysed again as a whole. The player never has to press anything.
// - It starts 20 seconds after the app is ready, and again 20 seconds after new analyses arrive without the check.
// - It waits for the recount (store/opponentSides.ts) and never runs while an analysis run is going or paused.
// - Two engines at most, so the computer stays free. Games that need no engine first (a moment each), then the newest
//   games first. Each game is saved as soon as it is done.
// - The engine is only used when Settings allows "Analyse games on this computer"; games that need it wait until then.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { GameAnalysis } from '../contracts/types';
import { brilliantChecked, checkOwnOf, checksWithoutEngine, withBrilliantCheck, type CheckLook } from '../core/brilliant';
import { EnginePool } from '../core/engine/pool';
import { isCounted } from '../core/opponent';
import { workerUrlFor, type EngineKind } from '../engine/files';
import { engineCountHere } from '../engine/workers';
import { useRun } from '../ui/analyse/runStore';
import { useOpponentSides } from './opponentSides';
import { dataEra, useApp } from './useApp';

/** Engines for the catch-up: few, so the computer stays free for the player (as for a background run). */
export const CATCH_UP_ENGINES = 2;
/** The wait after the app is ready, or after the analyses last changed, before it looks for work. */
export const CATCH_UP_AFTER_MS = 20_000;

interface Progress {
  running: boolean;
  done: number;
  total: number;
  failed: number;
  /** Games that need the engine while Settings does not allow it here. */
  waiting: number;
}

export const useBrilliantCheckProgress = create<Progress>()(() => ({ running: false, done: 0, total: 0, failed: 0, waiting: 0 }));

/** An analysis run, or the recount, is busy with the games: the catch-up waits for it. */
function busyElsewhere(): boolean {
  const run = useRun.getState().status;
  return run === 'running' || run === 'paused' || useOpponentSides.getState().running;
}

let running = false;
/**
 * Games passed over in this session, with the analysis they had and whether the engine was allowed: one that failed,
 * or one that waits for the engine. Not tried again until its analysis or that setting changes (or the page reloads).
 */
const passed = new Map<string, { a: GameAnalysis; allowed: boolean }>();
const allowedNow = () => useApp.getState().settings.analyseOnThisDevice;
const passedOver = (id: string, a: GameAnalysis) => {
  const p = passed.get(id);
  return !!p && p.a === a && p.allowed === allowedNow();
};

/** Checks every counted analysis that lacks today's check. Safe to call often: it runs once at a time. */
export async function catchUpBrilliants(): Promise<void> {
  if (running || busyElsewhere()) return;
  const st = useApp.getState();
  const noEngine = (id: string) => checksWithoutEngine(st.analyses[id]?.budgetVersion ?? '');
  const todo = st.games
    .filter((g) => {
      const a = st.analyses[g.id];
      return !!a && isCounted(a) && !brilliantChecked(a) && !passedOver(g.id, a);
    })
    // games whose own second look is the check take a moment each, so their Brilliants are back first
    .sort((g, h) => Number(noEngine(h.id)) - Number(noEngine(g.id)) || h.playedAt - g.playedAt);
  if (!todo.length) return;
  running = true;
  useBrilliantCheckProgress.setState({ running: true, done: 0, total: todo.length, failed: 0, waiting: 0 });
  // "Delete everything" while this runs: the loop stops before its next save
  const era = dataEra();
  const pools = new Map<EngineKind, EnginePool>();
  const engines = (kind: EngineKind): EnginePool => {
    let p = pools.get(kind);
    if (!p) {
      const n = Math.min(CATCH_UP_ENGINES, engineCountHere(kind, useApp.getState().settings.analysisWorkers));
      p = new EnginePool(n, workerUrlFor(kind, false));
      pools.set(kind, p);
    }
    return p;
  };
  let failedInARow = 0;
  try {
    for (const g of todo) {
      if (dataEra() !== era || busyElsewhere()) break;
      const a = useApp.getState().analyses[g.id];
      if (a && isCounted(a) && !brilliantChecked(a)) {
        const allowed = allowedNow();
        try {
          const kind = checkOwnOf(a.budgetVersion).engine;
          const look: CheckLook | null = allowed ? (fen, o) => engines(kind).analyse(fen, { nodes: o.nodes, multipv: o.lines }) : null;
          const r = await withBrilliantCheck(a, look);
          if (dataEra() !== era) break;
          if (!r) {
            passed.set(g.id, { a, allowed });
            useBrilliantCheckProgress.setState((p) => ({ waiting: p.waiting + 1 }));
          } else if (useApp.getState().analyses[g.id] === a) {
            // saved only onto the same analysis: a game analysed again meanwhile got its own check
            await useApp.getState().saveAnalysis(r.analysis);
          }
          failedInARow = 0;
        } catch {
          passed.set(g.id, { a, allowed });
          useBrilliantCheckProgress.setState((p) => ({ failed: p.failed + 1 }));
          // twice in a row: the engine itself is the trouble; try again later
          if (++failedInARow >= 2) break;
        }
      }
      useBrilliantCheckProgress.setState((p) => ({ done: p.done + 1 }));
      // let the page breathe between games
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    for (const p of pools.values()) p.terminate();
    running = false;
    useBrilliantCheckProgress.setState({ running: false });
  }
}

/** Mount once (in App): looks for work 20 seconds after the app is ready, and again after the analyses or the setting change. */
export function useCatchUpBrilliants(enabled: boolean): void {
  const analyses = useApp((s) => s.analyses);
  const allowed = useApp((s) => s.settings.analyseOnThisDevice);
  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => void catchUpBrilliants(), CATCH_UP_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [enabled, analyses, allowed]);
}
