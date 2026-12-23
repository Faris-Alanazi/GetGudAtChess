// What the better move does against the answer the played one allows: that answer cannot be played any more, or it would let
// something fall now. Only what the board shows by itself, so it is a fact about the two moves, and nobody has to believe an
// engine.
import type { Move, Square } from 'chess.js';
import { load, moveToUci, playUci, ROLE, winningCaptures } from './board';
import { between, say, takenOn } from './say';

/** "your" for the player's own moves, "their" for the opponent's. */
interface Whose { your: string; their: string }

/** What can be taken with a gain on this board, by the square it stands on; not where they win as much back at once. */
function falls(fen: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const { uci, gain } of winningCaptures(fen)) {
    const m = playUci(load(fen)!, uci);
    if (!m || gain <= (out.get(takenOn(m)) ?? 0)) continue;
    if (Math.max(0, ...winningCaptures(m.after).filter((x) => x.uci.slice(2, 4) !== m.to).map((x) => x.gain)) < gain) out.set(takenOn(m), gain);
  }
  return out;
}
/** Somewhere else on the board a pawn is too little to be a word against a move. */
const ELSEWHERE = 2;

/**
 * Words that stand after "Better was pawn to e6: ". `reply`: their best answer to the played move. `next`: their best answer to
 * the better one, when it is known. Null: the answer is still there, or the board does not show why not.
 */
export function stops(best: Move, reply: Move, v: Whose, next?: Move): string | null {
  const then = load(best.after);
  if (!then || (next && moveToUci(next) === moveToUci(reply))) return null;
  const [us, them] = v.your === 'your' ? ['you', 'them'] : ['them', 'you'];
  const it = `${v.their} ${ROLE[reply.piece]}`;
  const stands = then.get(reply.from);
  if (stands?.type !== reply.piece || stands.color !== reply.color) {
    if (!best.captured || takenOn(best) !== reply.from) return null;
    return `it takes ${it} on ${reply.from} before it ${reply.captured ? `takes ${v.your} ${ROLE[reply.captured]} on ${takenOn(reply)}` : `goes to ${reply.to}`}`;
  }
  const same = playUci(load(best.after)!, moveToUci(reply));
  // what it takes stands there after the better move as well: else it is another move
  const prey = reply.captured && then.get(takenOn(reply) as Square);
  const still = !reply.captured || (!!prey && prey.type === reply.captured && prey.color === best.color);
  if (!same) {
    if (!still) return null;
    if (then.inCheck()) return `it gives check, so ${say(reply)} has to wait`;
    if (reply.isKingsideCastle() || reply.isQueensideCastle()) return `it stops ${them} from ${say(reply)} for now`;
    if (best.to === reply.to && !reply.captured) return `it takes the square ${reply.to} before ${it} gets there`;
    return between(reply.from, reply.to).includes(best.to) ? `it blocks the way of ${it} to ${reply.to}` : null;
  }
  // the piece it takes has gone, and it is not simply taken somewhere else
  if (!still) {
    return best.from === takenOn(reply) && !best.captured && next && takenOn(next) !== best.to ? `it moves ${v.your} ${ROLE[best.piece]} away before ${it} can take it` : null;
  }
  // it can be played, and then something of theirs falls that did not fall after the played move
  const was = falls(reply.after), now = [...falls(same.after)].filter(([sq]) => !was.has(sq));
  if (now.some(([sq]) => sq === reply.to)) return `after it, ${say(reply)} lets ${us} take the ${ROLE[same.promotion ?? reply.piece]} there`;
  const [top] = now.filter(([, gain]) => gain >= ELSEWHERE).sort((a, b) => b[1] - a[1]);
  const lost = top && load(same.after)!.get(top[0] as Square);
  return lost ? `after it, ${say(reply)} lets ${us} take ${v.their} ${ROLE[lost.type]} on ${top[0]}` : null;
}
