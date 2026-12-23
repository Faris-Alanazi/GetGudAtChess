// The precise kind of a costly move: which question would have caught it (and whether the move itself was safe), and what was missed.
// Nothing is guessed here. It reads the checked explanation of the move (core/why.ts: every sentence there is
// something the code has seen on the board) and gives it a name that can be counted and trained:
//   it loses material      -> how: moved into a capture, left another piece open, a fork, a check, ...
//   a win was missed       -> how: a free piece, a winning trade, a fork, a check, an attack, ...
//   the right piece taken  -> but with the wrong piece (the best move takes the same piece another way)
//   checkmate              -> allowed, or missed
//   nothing won or lost    -> a weaker move; named by where in the game it happened
import type { MoveRecord, SpotId } from '../contracts/types';
import { WINNING } from '../contracts/config';
import { explainMove, type Mechanism, type WinHow } from './why';

const LOSES: Record<Mechanism, SpotId> = {
  moved_into_capture: 'safe.into_take',
  left_unprotected: 'safe.exposed',
  blocked_protector: 'safe.exposed',
  opened_line: 'safe.exposed',
  ignored_threat: 'threat.ignored',
  fork: 'safe.fork',
  check_then_take: 'safe.check',
  removed_protector: 'safe.guard_taken',
  pawn_gets_through: 'safe.pawn_through',
  trapped: 'safe.trapped',
  other: 'safe.later',
};

const WINS: Record<WinHow, SpotId> = {
  free_piece: 'chance.free_piece',
  worth_more: 'chance.trade',
  trade: 'chance.trade',
  fork: 'chance.fork',
  check_then_take: 'chance.check',
  attack: 'chance.attack',
  later: 'chance.later',
};

/** What the rules need of a move: the saved analysis has all of it (contracts MoveRecord). */
export type SpotInput = Pick<MoveRecord, 'fenBefore' | 'uci' | 'phase' | 'winBefore'> & Partial<Pick<MoveRecord, 'refutation' | 'lines' | 'bestUci'>>;

/** A weaker move where nothing is won or lost at once: named by where in the game it happened. */
function calmSpot(m: Pick<MoveRecord, 'phase' | 'winBefore'>): SpotId {
  if (m.phase === 'opening') return 'better.opening';
  if (m.phase === 'endgame') return 'better.endgame';
  return m.winBefore >= WINNING ? 'better.winning' : 'better.calm';
}

/** The precise kind of one costly move, from the position, the move, the engine's answer to it and its best line. */
export function spotOfMove(m: SpotInput): SpotId {
  const why = explainMove({
    fenBefore: m.fenBefore,
    uci: m.uci,
    refutation: m.refutation,
    bestLine: m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : undefined),
    mine: true,
  });
  if (!why) return calmSpot(m);
  if (why.kind === 'allows_mate') return 'safe.mate';
  if (why.kind === 'missed_mate') return 'chance.mate';
  if (why.kind === 'loses_material') return LOSES[why.mechanism ?? 'other'];
  if (why.kind === 'missed_win') return WINS[why.how ?? 'later'];
  // the same piece was taken either way, only with the other piece: a kind of its own, whatever the phase
  if (why.sameCapture) return 'chance.wrong_piece';
  return calmSpot(m);
}
