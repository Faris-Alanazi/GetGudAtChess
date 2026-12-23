// The engine's part of "Safe or not?" (src/trainer/safe.ts says which moves are asked about and judges the answers).
// Every position is looked at afresh, before and after the move, with at least SAFE_NODES positions searched, and never
// taken from the game's own analysis: the round must be right on its own.
import { load, playUci } from '../../src/core/board';
import { judgeNotSafe, judgeSafe, SAFE, tempting, type Candidate } from '../../src/trainer/safe';
import type { SafeRound } from '../../src/trainer/types';
import type { SpotId } from '../../src/contracts/types';
import type { CoachEngine } from '../coach/nodeEngine';

export const SAFE_NODES = 1_000_000;
/** The look that lists every reply: more lines side by side need more of the engine's time. */
export const REPLY_NODES = 2_000_000;
export const REPLY_LINES = 8;

function afterMove(c: Candidate): string | null {
  const board = load(c.fen);
  return board && playUci(board, c.uci) ? board.fen() : null;
}

/** Is a move that lost a lot in the game really not safe, and which replies show it? A round, or why it is not used. */
export async function checkNotSafe(engine: CoachEngine, c: Candidate): Promise<SafeRound | string> {
  const after = afterMove(c);
  if (!after) return 'the move cannot be played';
  const [before] = await engine.analyse(c.fen, SAFE_NODES, 1);
  const [best] = await engine.analyse(after, SAFE_NODES, 1);
  if (!before || !best) return 'the engine has no line here';
  // the second, dearer look only when the first one leaves a chance
  const lost = before.win - (100 - best.win);
  const replies = lost >= SAFE.notSafeFrom ? await engine.analyse(after, REPLY_NODES, REPLY_LINES) : [best];
  return judgeNotSafe(c, { before, best, replies, asked: REPLY_LINES });
}

/** Is a move that looks risky really safe, and what happens to their most tempting try? */
export async function checkSafe(engine: CoachEngine, c: Candidate, spot: SpotId | undefined): Promise<SafeRound | string> {
  const after = afterMove(c);
  if (!after) return 'the move cannot be played';
  const [before] = await engine.analyse(c.fen, SAFE_NODES, 1);
  const [best] = await engine.analyse(after, SAFE_NODES, 1);
  if (!before || !best) return 'the engine has no line here';
  const take = before.win - (100 - best.win) < SAFE.safeUnder ? tempting(c.fen, c.uci) : null;
  const tried = take && take !== best.uci ? (await engine.analyse(after, SAFE_NODES, 1, [take]))[0] : best;
  return judgeSafe(c, { before: before.win, best, tried: tried ?? best }, spot);
}
