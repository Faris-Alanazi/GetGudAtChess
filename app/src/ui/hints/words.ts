// The words on the two hint buttons: their names and their tooltips.
import { HINT_KEYS } from './keys';
import type { HintKind } from './store';

export const HINT_LABEL: Record<HintKind, string> = { best: 'Show best move', threat: 'Show threat' };

/**
 * The button's tooltip: its name and its key ("Show best move (B)"), as the other buttons under the board write it,
 * and the engine's problem when it had one, so a switch that draws nothing says why.
 */
export function hintTitle(kind: HintKind, problem?: string | null): string {
  const base = `${HINT_LABEL[kind]} (${HINT_KEYS[kind].toUpperCase()})`;
  const p = problem?.trim();
  if (!p) return base;
  return `${base}. The engine had a problem: ${p}${/[.!?]$/.test(p) ? '' : '.'}`;
}
