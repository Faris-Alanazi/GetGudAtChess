// The words and numbers of the small "the engine is checking your games" line in the menus.
import type { RunProblem, RunStatus } from './runStore';

/** The line shows while a run is going or paused, except on the page that already shows the run in full. */
export function showsRunLine(status: RunStatus, pathname: string): boolean {
  return (status === 'running' || status === 'paused') && pathname !== '/analyse';
}

/** "Analysing", "Paused", or "Paused: needs you" when the run stopped by itself and waits for the player. */
export function runLineWords(status: RunStatus, problem: RunProblem | null): string {
  if (status !== 'paused') return 'Analysing';
  return problem ? 'Paused: needs you' : 'Paused';
}

/** How far the run is, 0 to 100, counted in positions (counted in games it would jump). */
export function runLinePct(progress: { positionsDone: number; positionsTotal: number } | null): number {
  if (!progress || progress.positionsTotal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((progress.positionsDone / progress.positionsTotal) * 100)));
}
