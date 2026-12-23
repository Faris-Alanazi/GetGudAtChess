// The "Why?" input for a board that shows a list of moves (the analysis board, /play after the game): it explains the
// last move on the board, from the position before it. With no move yet, it explains the position itself. The questions
// are always his: when only the other side's moves could be explained (no move yet and they are to move, or their only
// move ended the game), there is nothing to explain (their win once showed under "Chance?").
import { load } from '../core/board';
import type { WhyInput } from './why';

export interface PlayedStep { uci: string; fen: string }

/** `bottom`: the side at the bottom of the board, whose moves are "your" moves. */
export function inputFromMoves(startFen: string, steps: readonly PlayedStep[], bottom: 'white' | 'black'): WhyInput | null {
  const me = bottom === 'white' ? 'w' : 'b';
  const fenAt = (n: number) => (n === 0 ? startFen : steps[n - 1].fen);
  const n = steps.length;
  if (n === 0) return fenAt(0).split(' ')[1] === me ? { fen: startFen, mine: true } : null;
  const fen = fenAt(n - 1);
  const mine = fen.split(' ')[1] === me;
  // After THEIR move the questions are his, about the position he now faces (src/why/turn.ts). When their move ended
  // the game, there is nothing left to ask there: his own last move is explained instead.
  if (!mine) {
    const now = steps[n - 1].fen;
    const over = (load(now)?.moves().length ?? 0) === 0;
    if (!over) return { fen: now, turn: true, prev: { fen, uci: steps[n - 1].uci } };
    return n >= 2 ? inputFromMoves(startFen, steps.slice(0, n - 1), bottom) : null;
  }
  const input: WhyInput = { fen, played: steps[n - 1].uci, mine };
  if (n >= 2) input.prev = { fen: fenAt(n - 2), uci: steps[n - 2].uci };
  return input;
}
