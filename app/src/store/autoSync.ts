// The automatic game check: when the app opens, and at most every 15 minutes while it is open,
// look for new chess.com games; analyse new ones in the background if the player allows it.
import { useEffect } from 'react';
import { create } from 'zustand';
import { dataEra, useApp } from './useApp';
import { syncChessCom } from './chesscom';
import { useRun } from '../ui/analyse/runStore';

export const AUTO_CHECK_EVERY_MS = 15 * 60 * 1000;
const TICK_MS = 60 * 1000;

interface AutoState {
  notice: string | null;
  lastAt: number;
  dismiss(): void;
}

export const useAutoCheck = create<AutoState>()((set) => ({
  notice: null,
  lastAt: 0,
  dismiss: () => set({ notice: null }),
}));

let busy = false;

/** One check. Skipped when one is already going, when the last was under 15 minutes ago, or without a username. */
export async function autoCheck(): Promise<void> {
  if (busy || Date.now() - useAutoCheck.getState().lastAt < AUTO_CHECK_EVERY_MS) return;
  await useApp.getState().init();
  const { settings, games, loadError } = useApp.getState();
  if (loadError || !settings.username.trim()) return;
  busy = true;
  useAutoCheck.setState({ lastAt: Date.now() });
  const era = dataEra();
  try {
    const before = new Set(games.map((g) => g.id));
    const r = await syncChessCom(settings.username);
    if (r.added <= 0) return;
    // everything was deleted while the check ran: no engine run on games that are gone, and no notice
    if (dataEra() !== era) return;
    const fresh = useApp.getState().games.filter((g) => !before.has(g.id)).map((g) => g.id);
    const word = `${r.added} new game${r.added === 1 ? '' : 's'} from chess.com`;
    let notice = `${word}.`;
    if (useApp.getState().settings.analyseOnThisDevice) {
      const run = useRun.getState();
      // Never get in the way of a run the player started (or one already going).
      if (run.status === 'running' || run.status === 'paused') {
        notice = `${word}. They will wait until the current run is done.`;
      } else {
        run.start({ background: true, only: fresh });
        notice = `${word}. Checking ${r.added === 1 ? 'it' : 'them'} in the background.`;
      }
    }
    useAutoCheck.setState({ notice });
  } catch {
    // No connection or chess.com did not answer: try again next time, quietly.
  } finally {
    busy = false;
  }
}

/** Mount once (in App): checks on open, then every 15 minutes. */
export function useAutoGameCheck(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    void autoCheck();
    const t = window.setInterval(() => void autoCheck(), TICK_MS);
    return () => window.clearInterval(t);
  }, [enabled]);
}
