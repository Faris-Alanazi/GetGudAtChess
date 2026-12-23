// The hints on one board: the arrows to draw now. For a board that shows a finished game or a free position; never a
// practice page (guard.test.ts), and during a live game pass `enabled: false`.
//
//   const hints = useHintArrows({ fen, game: { moves, saved: analysis?.moves, ply }, enabled });
//   <Board shapes={withHints(pageShapes, hints.shapes)} ... />
//
// The logic is in plain functions (best.ts, threat.ts, plan.ts, engine.ts), tested without a browser; this file only
// ties them to React.
import { useEffect, useMemo, useState } from 'react';
import type { BoardShape } from '../board/Board';
import type { GameBoard } from './best';
import { hintEngine } from './engine';
import { hintArrows, hintStatus, planHints } from './plan';
import { useHints } from './store';

export interface HintBoard {
  /** The position on the board. */
  fen: string;
  /** When the board steps through a saved game: its moves, its analysis (if any) and how many moves are on the board. */
  game?: GameBoard;
  /** false hides the hints for now: a live game, an explanation shown on the board, an open question of the coach. */
  enabled?: boolean;
}

export interface HintArrows {
  /** The hint arrows, for the board's `shapes` (merge them with the page's own through withHints). */
  shapes: BoardShape[];
  /** The engine is still working on something the hints need. */
  waiting: boolean;
  /** The engine's last problem, in words (it could not start, say), while it keeps an arrow from being drawn; else null. */
  problem: string | null;
}

export function useHintArrows({ fen, game, enabled = true }: HintBoard): HintArrows {
  const best = useHints((s) => s.showBest) && enabled;
  const threat = useHints((s) => s.showThreat) && enabled;
  const moves = game?.moves;
  const saved = game?.saved;
  const ply = game?.ply;
  const plan = useMemo(
    () => planHints({ fen, game: moves && ply !== undefined ? { moves, saved, ply } : undefined, best, threat }),
    [fen, moves, saved, ply, best, threat],
  );

  // Ask the engine for what is missing; a new board replaces the old wish (stale positions are never searched).
  const [, setAnswers] = useState(0);
  const wish = plan.fens.join('\n');
  useEffect(() => {
    if (!wish) return;
    return hintEngine.want(wish.split('\n'), () => setAnswers((n) => n + 1));
  }, [wish]);

  // Arrows drawn before the board has its size come out broken (see ExampleBoard in evaluation/parts.tsx): the first
  // arrows wait one frame.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const linesOf = (f: string) => hintEngine.linesOf(f);
  return { shapes: ready ? hintArrows(plan, linesOf) : [], ...hintStatus(plan, linesOf, hintEngine.problem) };
}
