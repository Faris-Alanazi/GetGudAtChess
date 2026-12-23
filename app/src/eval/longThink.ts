// One line for a game's report, only when it is true: his longest think went to a move where several moves were
// equally good. The time spent there is missing later, and here one of his own games shows it. It is said only when all of this holds:
//   long     at least 8% of the clock he began with, and at least 3 times his usual move in this game
//   easy     the engine's second-best move is within 3 points of its best (the findings' "easy" move)
//   right    his own move was as good too: after half of his long thinks on easy moves he still went wrong, and then
//            "it did not matter what you played" would be false
//   open     the game was not decided yet: in a won or lost position every move is as good as the next
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';

export const THINK = {
  /** Part of the starting clock. */
  share: 0.08,
  /** Times his usual (middle) move in this game. */
  times: 3,
  /** Points of winning chance that count as equally good. */
  equal: 3,
  /** With fewer timed moves "usual" means nothing. */
  moves: 10,
} as const;

export interface LongThink {
  ply: number;
  moveNumber: number;
  seconds: number;
  /** Three moves or more were as good (the engine looked at three); false: two that we know of. */
  several: boolean;
}

type Timed = MoveRecord & { timeSpent: number };
const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export function longestThink(game: Pick<GameRecord, 'speed' | 'baseSeconds'>, a: Pick<GameAnalysis, 'moves'>): LongThink | null {
  if (!game.baseSeconds || game.speed === 'daily') return null;
  const mine = a.moves.filter((m): m is Timed => m.isPlayer && m.timeSpent !== undefined);
  if (mine.length < THINK.moves) return null;
  const top = mine.reduce((best, m) => (m.timeSpent > best.timeSpent ? m : best));
  const long = top.timeSpent >= THINK.share * game.baseSeconds && top.timeSpent >= THINK.times * middle(mine.map((m) => m.timeSpent));
  const easy = top.secondWin !== undefined && top.winBefore - top.secondWin <= THINK.equal;
  const right = top.loss <= THINK.equal;
  if (!long || !easy || !right || top.decided) return null;
  const three = top.lines && top.lines.length >= 3 ? [...top.lines].sort((x, y) => y.win - x.win) : null;
  return {
    ply: top.ply, moveNumber: top.moveNumber, seconds: top.timeSpent,
    several: !!three && three[0].win - three[2].win <= THINK.equal,
  };
}

function lengthOf(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} seconds`;
  const min = Math.floor(s / 60);
  return s % 60 ? `${min} min ${s % 60} s` : `${min} minute${min === 1 ? '' : 's'}`;
}

/** The line in three parts; the middle one is the link to the move. */
export function thinkWords(t: LongThink): [string, string, string] {
  return ['Longest think: ', `move ${t.moveNumber}`, `, ${lengthOf(t.seconds)}. ${t.several ? 'Several' : 'Two'} moves were equally good there.`];
}
