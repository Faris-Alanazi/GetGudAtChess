// A paused game from before 23 Dec 2026, played with the old "AI coach": what it had open becomes what a game with the
// coach has open, so it goes on as one. Read once, when such a game is opened; it is saved as a game with the coach from
// then on. (Its small practice, which only paused the game, is not opened again.)
import type { MoveFacts, SlipTheme } from '../../coach/protocol';
import type { NetState } from './paused';
import { QUESTION_FOR_THEME, freshNet } from './safetyNet';

/** The part of the old file that matters. */
export interface OldCoach {
  /** The mistake he was looking for a better move at: the position before it, and his tries so far. */
  mem: { retry: { fenBefore: string; tries: number; theme: SlipTheme | null } | null };
  /** 1: his mistake stands on the board and the game waits. 2: his second try was taken back, the answer is shown. 3: as 1, once more. */
  slip: { stage: 1 | 2 | 3; facts: MoveFacts } | null;
}

export function netOfOld({ mem, slip }: OldCoach): NetState {
  const theme = slip?.facts.theme ?? mem.retry?.theme ?? null;
  const question = theme && QUESTION_FOR_THEME[theme];
  const at = mem.retry?.fenBefore ?? slip?.facts.fenBefore;
  const card = slip && { question, facts: slip.facts };
  return {
    mem: mem.retry ? { retry: { fenBefore: mem.retry.fenBefore, tries: mem.retry.tries, question } } : freshNet(),
    stops: at ? [{ fenBefore: at, question, fixed: false }] : [],
    stop: slip?.stage === 2 ? null : card,
    answer: slip?.stage === 2 ? card : null,
  };
}
