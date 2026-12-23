// Once, in the background: every saved analysis counted with the current rules, from its saved moves (no engine):
// the player's events (mistakes and their causes, chances, threats) and the opponent's side, which the Progress page
// compares the player with. Needed after the rules change (core/events.ts EVENTS_VERSION, core/opponent.ts
// OPPONENT_VERSION), so old and new games are counted the same way. New analyses are already counted.
// About a third of a second a game, in a worker, newest games first. A mistake position whose cause changed is
// updated too.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { isCounted, recount } from '../core/opponent';
import { dataEra, useApp } from './useApp';

interface Progress {
  running: boolean;
  done: number;
  total: number;
  failed: number;
}

export const useOpponentSides = create<Progress>()(() => ({ running: false, done: 0, total: 0, failed: 0 }));

type Counted = ReturnType<typeof recount>;
type Reply = { id: string; counted?: Counted; error?: string };

/** One game counted again: in a worker when the browser has one, else right here. */
function makeComputer(): { run(game: GameRecord, moves: MoveRecord[]): Promise<Counted>; stop(): void } {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('../core/opponent.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  if (!worker) {
    return {
      run: (game, moves) => new Promise((resolve, reject) => setTimeout(() => {
        try { resolve(recount(game, moves)); } catch (e) { reject(e); }
      }, 0)),
      stop: () => {},
    };
  }
  const w = worker;
  const waiting = new Map<string, { resolve: (s: Counted) => void; reject: (e: Error) => void }>();
  w.onmessage = (e: MessageEvent<Reply>) => {
    const job = waiting.get(e.data.id);
    if (!job) return;
    waiting.delete(e.data.id);
    if (e.data.counted) job.resolve(e.data.counted);
    else job.reject(new Error(e.data.error ?? 'The game could not be counted.'));
  };
  w.onerror = (e) => {
    for (const job of waiting.values()) job.reject(new Error(e.message || 'The worker stopped.'));
    waiting.clear();
  };
  return {
    run: (game, moves) => new Promise((resolve, reject) => {
      waiting.set(game.id, { resolve, reject });
      w.postMessage({ id: game.id, game, moves });
    }),
    stop: () => w.terminate(),
  };
}

let running = false;

/** Counts and saves every analysis that does not follow the current rules. Safe to call often: it runs once at a time. */
export async function fillOpponentSides(): Promise<void> {
  if (running) return;
  const st = useApp.getState();
  const todo = st.games
    .filter((g) => { const a = st.analyses[g.id]; return !!a && !isCounted(a); })
    .sort((a, b) => b.playedAt - a.playedAt);
  if (!todo.length) return;
  running = true;
  useOpponentSides.setState({ running: true, done: 0, total: todo.length, failed: 0 });
  const computer = makeComputer();
  // "Delete everything" while this runs: the loop stops before its next save
  const era = dataEra();
  try {
    for (const g of todo) {
      const a = useApp.getState().analyses[g.id];
      if (a && !isCounted(a)) {
        try {
          const counted = await computer.run(g, a.moves);
          if (dataEra() !== era) break;
          // save onto the newest copy: another part of the app may have saved this analysis meanwhile
          const latest = useApp.getState().analyses[g.id];
          if (latest && !isCounted(latest)) {
            const next: GameAnalysis = { ...latest, ...counted };
            await useApp.getState().saveAnalysis(next);
            await updateDrillCauses(next, era);
          }
        } catch {
          useOpponentSides.setState((p) => ({ failed: p.failed + 1 }));
        }
      }
      useOpponentSides.setState((p) => ({ done: p.done + 1 }));
    }
  } finally {
    computer.stop();
    running = false;
    useOpponentSides.setState({ running: false });
  }
}

/** A mistake position keeps the cause, the precise kind and the kind of trick of its mistake as counted now. */
async function updateDrillCauses(a: GameAnalysis, era: number): Promise<void> {
  const st = useApp.getState();
  const byId = new Map(a.ledger.map((e) => [e.id, e]));
  for (const d of st.drills) {
    if (d.gameId !== a.gameId) continue;
    const e = byId.get(d.id);
    if (dataEra() !== era) return;
    if (e && (e.cause !== d.cause || e.spot !== d.spot || e.tags.join() !== d.tags.join())) {
      await st.saveDrill({ ...d, cause: e.cause, ...(e.spot ? { spot: e.spot } : {}), tags: e.tags });
    }
  }
}

/** Starts the work a few seconds after the app is ready, and again when new analyses arrive without it. */
export function useFillOpponentSides(enabled: boolean): void {
  const analyses = useApp((s) => s.analyses);
  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => void fillOpponentSides(), 3000);
    return () => window.clearTimeout(t);
  }, [enabled, analyses]);
}
