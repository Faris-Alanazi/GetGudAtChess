// What the page "Win it" (ui/winit) needs: his won games that got away, each one confirmed by the engine's second look, how
// he did in them so far, and saving a result. What a game is and when it comes back: winit.ts.
import { useEffect, useMemo, useRef } from 'react';
import { useApp } from '../store/useApp';
import { askForScan, shouldAskForScan, useVisionChecks } from '../store/visionChecks';
import { useTrainerStore } from './store';
import { tasksOf, type WinCheck, type WinResult, type WinTask } from './winit';

export interface Wins {
  loading: boolean;
  error?: string;
  /** His games, the newest first. */
  tasks: WinTask[];
  /** Games that still wait for the engine's second look. */
  waiting: number;
  results: WinResult[];
  checks: WinCheck[];
  save(r: WinResult): Promise<void>;
}

export function useWins(): Wins {
  const ready = useApp((s) => s.ready);
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const { wins, winChecks, loaded, error, load, loadWinChecks, saveWin } = useTrainerStore();
  useEffect(() => { void load(); }, [load]);
  const { tasks, waiting } = useMemo(() => tasksOf(games, analyses, winChecks), [games, analyses, winChecks]);

  // new looks are read as the background job makes them; a job that rests while a game waits is asked to go on
  const job = useVisionChecks();
  const left = job?.winsWaiting;
  useEffect(() => {
    if (loaded && left !== undefined) void loadWinChecks().catch(() => {});
  }, [loaded, left, loadWinChecks]);
  const idle = !!job && !job.running;
  const askedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!loaded || !shouldAskForScan({ waiting, jobIdle: idle, askedFor: askedFor.current })) return;
    askedFor.current = waiting;
    void askForScan();
  }, [loaded, waiting, idle]);

  return { loading: !ready || !loaded, error, tasks, waiting, results: wins, checks: winChecks, save: saveWin };
}
