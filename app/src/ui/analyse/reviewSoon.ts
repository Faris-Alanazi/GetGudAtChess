// A finished game reviewed by the engine in the background: a game resigned in My games, a game added by hand, or a
// game played here whose page was left before its review was done. The same run as new chess.com games
// (store/autoSync.ts): only the local engine, never the coach. A run already going is never interrupted: the games wait
// and their own run starts when it is done. Nothing starts by itself when "Analyse games on this computer" is off.
import { useApp } from '../../store/useApp';
import { useRun } from './runStore';

let waiting: string[] = [];
let unsubscribe: (() => void) | null = null;

function watch(): void {
  if (unsubscribe) return;
  unsubscribe = useRun.subscribe((s) => {
    if (s.status !== 'finished' || !waiting.length) return;
    const ids = waiting;
    waiting = [];
    unsubscribe?.();
    unsubscribe = null;
    // not inside the store's own change: the new run starts right after it
    setTimeout(() => useRun.getState().start({ background: true, only: ids }), 0);
  });
}

/** Reviews these games: now, later (after the run going now), or not by itself ("Analyse games on this computer" off). */
export function reviewSoon(ids: string[]): 'now' | 'later' | 'off' {
  if (!useApp.getState().settings.analyseOnThisDevice) return 'off';
  const run = useRun.getState();
  if (run.status === 'running' || run.status === 'paused') {
    waiting = [...new Set([...waiting, ...ids])];
    watch();
    return 'later';
  }
  run.start({ background: true, only: ids });
  return 'now';
}

/** The games waiting for the run going now to finish. */
export function waitingForReview(): string[] {
  return [...waiting];
}

/** Forgets the waiting games (tests). */
export function forgetWaiting(): void {
  waiting = [];
  unsubscribe?.();
  unsubscribe = null;
}
