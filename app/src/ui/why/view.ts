// Which board a "Why?" line puts on the board. None until the player presses a line: the board then stays on the real
// position and can still be moved. (With Why? on, a move on the analysis board once led back to
// the same position: the board had jumped by itself to the first line's own board (often the position before the
// move) and could not be moved there.)
import type { Why, WhyView } from '../../why/why';

export function shownView(why: Why | null, pick: number | null): WhyView | null {
  if (!why || pick == null || !why.views.length) return null;
  return why.views[Math.min(pick, why.views.length - 1)] ?? null;
}
