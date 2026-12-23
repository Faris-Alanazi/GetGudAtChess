import { CURRENT_GRADING, gradingOf } from './presets';

interface GameLike { id: string; playedAt: number; plyCount: number }
interface AnalysisLike { budgetVersion: string }

/** Analysed with the current grading, whatever the engine or strength: its marks stay until a re-check. */
export function isAnalysed(a: AnalysisLike | undefined, grading: string = CURRENT_GRADING): boolean {
  return !!a && gradingOf(a.budgetVersion) === grading;
}

const newestFirst = <G extends GameLike>(list: G[]) => list.sort((x, y) => y.playedAt - x.playedAt);

/**
 * Games the normal run analyses: never analysed, or with an older grading. `chosenStamp` is the
 * stamp new analyses get; its grading is the one that counts.
 */
export function waitingGamesFor<G extends GameLike>(games: G[], analyses: Record<string, AnalysisLike>, chosenStamp: string): G[] {
  const grading = gradingOf(chosenStamp) ?? CURRENT_GRADING;
  return newestFirst(games.filter((g) => g.plyCount > 0 && !isAnalysed(analyses[g.id], grading)));
}

/** "Re-check all games": every game with moves whose stamp is not the chosen one. */
export function recheckGames<G extends GameLike>(games: G[], analyses: Record<string, AnalysisLike>, chosenStamp: string): G[] {
  return newestFirst(games.filter((g) => g.plyCount > 0 && analyses[g.id]?.budgetVersion !== chosenStamp));
}
