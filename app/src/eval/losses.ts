// Why a game was lost, as ONE clear reason per game, from the saved analysis (no new engine work, no AI):
//   slip   he was clearly winning (75 or more on two of his turns in a row) and it got away
//   blow   no clear win, but still in the game (40 or more), and one move lost 20 points or more at a stroke
//   slide  no such move: the chance went down little by little
//   time   the clock ran out while the position was still fine (40 or more at the end)
// Tested on more than a hundred lost blitz and rapid games: every game gets exactly one reason. `gaveUp` stands beside the reason: he resigned with 30 or more.
// Everything here is from the player's side; a chance is the winning chance 0..100 with best play.
import type { GameAnalysis, GameRecord, LedgerEvent, MoveRecord, Phase, SpotId } from '../contracts/types';

export type LossHow = 'slip' | 'blow' | 'slide' | 'time';

export const LOSS = {
  /** Clearly winning (as in the other statistics: GameSummary.reachedWinning). */
  winning: 75,
  /** Still in the game. */
  alive: 40,
  /** One big mistake. */
  big: 20,
  /** A win that got away started with at least this. */
  slip: 10,
  /** He resigned with at least this left. */
  early: 30,
} as const;

/** One of his turns that mattered. */
export interface LossMoment {
  ply: number;
  moveNumber: number;
  san: string;
  fenBefore: string;
  phase: Phase;
  /** His chance at this turn, and at his next one (what was left after their answer). */
  from: number;
  to: number;
  clockAfter?: number;
  /** The kind of mistake, when the analysis named one. */
  spot?: SpotId;
  event?: LedgerEvent;
}

export interface LossReason {
  how: LossHow;
  /**
   * The move the reason is about. slip: where the win started to get away. blow: the one big mistake. slide: the
   * biggest step of his last way down (not an earlier mistake that they gave back). time: none.
   */
  move: LossMoment | null;
  /** slip only: the later move that lost what was left of the game, when that was another big mistake. */
  final: LossMoment | null;
  /**
   * The move that decided the game: the one that cost the most. slip: between his last clearly winning turn and the last
   * turn he was still in the game (often a later move than `move`). blow: the big mistake. slide and time: none.
   */
  decider: LossMoment | null;
  /** His chance when the game ended. */
  end: number;
  /** He resigned a game that was not lost. */
  gaveUp: boolean;
  /** He left such a game, or his connection went. */
  left: boolean;
}

interface Turns {
  me: MoveRecord[];
  end: number;
  next(i: number): number;
  drop(i: number): number;
  /** The last of his turns inside a stretch of two or more where he was clearly winning; -1 without one. */
  lastWin: number;
  /** The last of his turns where he was still in the game; -1 without one. */
  lastAlive: number;
}

function turnsOf(a: GameAnalysis): Turns | null {
  const all = [...a.moves].sort((x, y) => x.ply - y.ply);
  const me = all.filter((m) => m.isPlayer);
  const last = all.at(-1);
  if (!me.length || !last) return null;
  const end = last.isPlayer ? last.winAfter : 100 - last.winAfter;
  // his chance at his next turn; after his last move whatever was lower: that move's own result, or the end of the game
  const next = (i: number) => (i + 1 < me.length ? me[i + 1].winBefore : Math.min(end, me[i].winAfter));
  let lastWin = -1;
  for (let i = 1; i < me.length; i++) if (me[i].winBefore >= LOSS.winning && me[i - 1].winBefore >= LOSS.winning) lastWin = i;
  let lastAlive = -1;
  for (let i = me.length - 1; i >= 0 && lastAlive < 0; i--) if (me[i].winBefore >= LOSS.alive) lastAlive = i;
  return { me, end, next, drop: (i) => me[i].winBefore - next(i), lastWin, lastAlive };
}

function momentOf(a: GameAnalysis, t: Turns, i: number): LossMoment {
  const m = t.me[i];
  const event = a.ledger.find((e) => e.ply === m.ply);
  return {
    ply: m.ply, moveNumber: m.moveNumber, san: m.san, fenBefore: m.fenBefore, phase: m.phase,
    from: m.winBefore, to: t.next(i),
    ...(m.clockAfter !== undefined ? { clockAfter: m.clockAfter } : {}),
    ...(event ? { event } : {}),
    ...(event?.spot ? { spot: event.spot } : {}),
  };
}

/** The biggest drop among his turns from..to (the first one on a tie). */
function biggest(t: Turns, from: number, to: number): number {
  let best = from;
  for (let i = from + 1; i <= to; i++) if (t.drop(i) > t.drop(best) + 1e-9) best = i;
  return best;
}

/** Where a clear win started to get away: the last clearly winning turn, or the biggest drop after it when that turn itself lost little. */
function slipAt(t: Turns): number {
  if (t.lastWin < 0) return -1;
  if (t.drop(t.lastWin) >= LOSS.slip) return t.lastWin;
  return biggest(t, t.lastWin, Math.max(t.lastWin, t.lastAlive));
}

/** Where his last way down began: the highest point of the last stretch in which he was still in the game. */
function topOf(t: Turns): number {
  let top = Math.max(0, t.lastAlive);
  for (let i = top; i >= 0 && t.me[i].winBefore >= LOSS.alive; i--) if (t.me[i].winBefore > t.me[top].winBefore) top = i;
  return top;
}

/** The one reason this game was lost; null for a game that was not lost, or without moves of his. */
export function whyLost(game: Pick<GameRecord, 'result' | 'termination'>, a: GameAnalysis): LossReason | null {
  if (game.result !== 'loss') return null;
  const t = turnsOf(a);
  if (!t) return null;
  const early = t.end >= LOSS.early;
  const base = { end: t.end, gaveUp: early && game.termination === 'resignation', left: early && game.termination === 'abandoned' };
  if (game.termination === 'timeout' && t.end >= LOSS.alive) return { ...base, how: 'time', move: null, final: null, decider: null };
  const slip = slipAt(t);
  if (slip >= 0) {
    const k = t.lastAlive;
    const final = k > slip && t.drop(k) >= LOSS.big ? momentOf(a, t, k) : null;
    const decider = momentOf(a, t, biggest(t, t.lastWin, Math.max(t.lastWin, k)));
    return { ...base, how: 'slip', move: momentOf(a, t, slip), final, decider };
  }
  if (t.lastAlive >= 0 && t.drop(t.lastAlive) >= LOSS.big) {
    const move = momentOf(a, t, t.lastAlive);
    return { ...base, how: 'blow', move, final: null, decider: move };
  }
  return { ...base, how: 'slide', move: momentOf(a, t, biggest(t, topOf(t), t.me.length - 1)), final: null, decider: null };
}

/** A game he did not win although he was clearly winning: the turn where the win started to get away. Null for any other game. */
export function slippedWin(game: Pick<GameRecord, 'result'>, a: GameAnalysis): LossMoment | null {
  if (game.result === 'win') return null;
  const t = turnsOf(a);
  const i = t ? slipAt(t) : -1;
  return t && i >= 0 ? momentOf(a, t, i) : null;
}
