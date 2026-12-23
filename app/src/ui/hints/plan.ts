// From the two switches and the board to the arrows: what to ask the engine (planHints), what to draw once it has
// answered (hintArrows), and how the hint arrows sit next to the page's own drawings (withHints).
// The arrows are ordinary board shapes (Board.tsx BoardShape), so the board draws them exactly like every other
// arrow: from the edge of the moving piece to the edge of the target piece, see-through, centred, knight moves bent.
import type { EngineLine } from '../../contracts/types';
import type { BoardShape, Brush } from '../board/Board';
import { bestHintFor, onGameLine, samePosition, savedMove, type BestHint, type GameBoard } from './best';
import { threatFen, threatIsReal } from './threat';

/**
 * The board's own arrow colours (Board.tsx ARROW_COLOR): green is "Best move" on every screen (ArrowKey.tsx) and is
 * the green of "Show the better move"; red is danger, as in "Board vision" and "Colours".
 */
export const HINT_BRUSH = { best: 'green', threat: 'red' } as const satisfies Record<'best' | 'threat', Brush>;

export interface ThreatPlan {
  /** The position on the board. */
  fen: string;
  /** The same position with the side that just moved to move again: what the engine searches. */
  nullFen: string;
  /**
   * The threatening side's winning chance on the board, when the game's analysis has it. Otherwise the engine's look
   * at `fen` gives it.
   */
  realWin?: number;
}

export interface HintPlan {
  /** null: "Show best move" is off. */
  best: BestHint | null;
  /** null: "Show threat" is off, or there is nothing to look for (check, game over). */
  threat: ThreatPlan | null;
  /** The positions the engine must look at, most important first, no repeats. Empty: nothing to ask. */
  fens: string[];
}

type LinesOf = (fen: string) => readonly EngineLine[] | undefined;

/** What the hints need for the board showing `fen`; `game` when the board steps through a saved game. */
export function planHints(o: { fen: string; game?: GameBoard; best: boolean; threat: boolean }): HintPlan {
  const best = o.best ? bestHintFor(o.fen, o.game) : null;
  const threat = o.threat ? threatPlan(o.fen, o.game) : null;
  const fens: string[] = [];
  const add = (f: string) => {
    if (!fens.some((x) => samePosition(x, f))) fens.push(f);
  };
  if (best?.source === 'engine') add(best.fen);
  if (threat && threat.realWin === undefined) add(threat.fen);
  if (threat) add(threat.nullFen);
  return { best, threat, fens };
}

function threatPlan(fen: string, game?: GameBoard): ThreatPlan | null {
  const nullFen = threatFen(fen);
  if (!nullFen) return null;
  const realWin = savedRealWin(fen, game);
  return realWin === undefined ? { fen, nullFen } : { fen, nullFen, realWin };
}

/** The winning chance of the side that just moved, on the board, from the game's analysis (mover's side saved). */
function savedRealWin(fen: string, game?: GameBoard): number | undefined {
  if (!onGameLine(fen, game)) return undefined;
  if (game.ply === 0) {
    const first = savedMove(game, 0);
    return first ? 100 - first.winBefore : undefined;
  }
  return savedMove(game, game.ply - 1)?.winAfter;
}

/** Is the engine still to answer something the hints need? */
export function hintsWaiting(plan: HintPlan, linesOf: LinesOf): boolean {
  return plan.fens.some((f) => linesOf(f) === undefined);
}

/**
 * What the switches show: still working out an arrow, and the engine's problem (`problem`, the hint engine's last one)
 * only while an answer is missing: once every answer is known, an old problem keeps nothing from being drawn.
 */
export function hintStatus(plan: HintPlan, linesOf: LinesOf, problem: string | null): { waiting: boolean; problem: string | null } {
  const waiting = hintsWaiting(plan, linesOf);
  return { waiting, problem: waiting ? problem : null };
}

/** The arrows to draw now: the best move in green, a real threat in red. One arrow when both use the same squares. */
export function hintArrows(plan: HintPlan, linesOf: LinesOf): BoardShape[] {
  const out: BoardShape[] = [];
  const best = plan.best?.source === 'saved' ? plan.best.uci : plan.best ? linesOf(plan.best.fen)?.[0]?.uci : undefined;
  if (best) push(out, best, HINT_BRUSH.best);
  const threat = plan.threat ? threatMove(plan.threat, linesOf) : undefined;
  if (threat) push(out, threat, HINT_BRUSH.threat);
  return out;
}

/** The threatening move, when the threat is real (threat.ts threatIsReal); undefined otherwise or while waiting. */
export function threatMove(t: ThreatPlan, linesOf: LinesOf): string | undefined {
  const top = linesOf(t.nullFen)?.[0];
  if (!top) return undefined;
  const board = t.realWin === undefined ? linesOf(t.fen)?.[0] : undefined;
  // on the board the other side is to move, so the engine's number there is the other side's
  const realWin = t.realWin ?? (board ? 100 - board.win : undefined);
  if (realWin === undefined) return undefined;
  return threatIsReal({ realWin, nullWin: top.win, nullMate: top.mate }) ? top.uci : undefined;
}

const UCI = /^[a-h][1-8][a-h][1-8]/;

function push(out: BoardShape[], uci: string, brush: Brush): void {
  if (!UCI.test(uci)) return;
  const orig = uci.slice(0, 2);
  const dest = uci.slice(2, 4);
  if (out.some((s) => s.orig === orig && s.dest === dest)) return;
  out.push({ orig, dest, brush });
}

/**
 * The hint arrows with the page's own shapes: the hints first, so the page's arrows lie on top of them, and no hint
 * arrow on the same two squares as one the page already draws (two arrows on one path would hide each other).
 */
export function withHints(page: readonly BoardShape[], hints: readonly BoardShape[]): BoardShape[] {
  const taken = new Set(page.filter((s) => s.dest).map((s) => `${s.orig}${s.dest}`));
  return [...hints.filter((h) => !h.dest || !taken.has(`${h.orig}${h.dest}`)), ...page];
}
