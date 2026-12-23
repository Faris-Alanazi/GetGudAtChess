// The welcome steps: who sees them, where they start, and which games the engine checks first.
import type { GameRecord, Settings } from '../../contracts/types';
import { countsForEvaluation } from '../../eval';

export type WelcomeStep = 'name' | 'check' | 'goal' | 'done';

/** A fresh copy shows the welcome steps first: no games yet, and the steps were not finished or skipped. */
export function needsWelcome(settings: Pick<Settings, 'welcomeDone'>, gameCount: number): boolean {
  return !settings.welcomeDone && gameCount === 0;
}

/** Where the steps start for someone who comes back to them. */
export function firstStep(s: { games: number; analysed: number; running: boolean; goalSet: boolean }): WelcomeStep {
  if (!s.games) return 'name';
  if (!s.analysed && !s.running) return 'check';
  return s.goalSet ? 'done' : 'goal';
}

/**
 * The games to check first: the newest `n`. Games that count for the weak spots (blitz and rapid) come before
 * the others, so a short first run already finds his weak spots. A game without moves is never taken.
 */
export function firstBatch(games: GameRecord[], n: number): string[] {
  const newest = games.filter((g) => g.plyCount > 0).sort((a, b) => b.playedAt - a.playedAt);
  return [...newest.filter(countsForEvaluation), ...newest.filter((g) => !countsForEvaluation(g))].slice(0, n).map((g) => g.id);
}

/** How many games to check first: the latest 50, the latest 200 or all of them (a choice that would be the same is left out). */
export function batchChoices(total: number): { value: number; label: string }[] {
  return [
    ...[50, 200].filter((n) => n < total).map((n) => ({ value: n, label: `Latest ${n}` })),
    { value: total, label: `All ${total}` },
  ];
}
