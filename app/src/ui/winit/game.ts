// A game he plays on (the page "Win it"), as plain data: the moves, his chance after each of his own, and how it stopped.
// He always makes the first move. The engine's part is in useWinGame.ts.
import type { Color } from '../../contracts/types';
import { endOf, findSlip, stepsFrom, WINIT, type Slip, type WinResult, type WinStep, type WinTask } from '../../trainer/winit';

export interface WinStop {
  won: boolean;
  how: WinResult['how'];
  /** Which of his turns let the win go (0: the first): "Take it back" goes there. None when there is no one move to blame. */
  turn?: number;
  /** His chance before that move and after it, when the engine was asked. */
  before?: number;
  after?: number;
}

export interface WinPlay {
  steps: WinStep[];
  /** His winning chance after each of his moves (a basic mate has none: only the rules judge it). */
  after: number[];
  takebacks: number;
  stop: WinStop | null;
}

export const begin = (): WinPlay => ({ steps: [], after: [], takebacks: 0, stop: null });

export const isHisTurn = (p: WinPlay): boolean => !p.stop && p.steps.length % 2 === 0;
export const hisMoves = (p: WinPlay): number => Math.ceil(p.steps.length / 2);
export const fenOf = (startFen: string, p: WinPlay): string => p.steps.at(-1)?.fen ?? startFen;

/** The positions in which he has made a move, in order. */
export const turnFens = (startFen: string, p: WinPlay): string[] =>
  Array.from({ length: hisMoves(p) }, (_, i) => (i ? p.steps[2 * i - 1].fen : startFen));

/** One more move, by whoever is to move. Null: it cannot be played, or the game has stopped. */
export function withMove(startFen: string, p: WinPlay, uci: string): WinPlay | null {
  const step = p.stop ? undefined : stepsFrom(fenOf(startFen, p), [uci])[0];
  return step ? { ...p, steps: [...p.steps, step] } : null;
}

/** What the engine says of the move he has just made. */
export const withAnswer = (p: WinPlay, chance: number): WinPlay => ({ ...p, after: [...p.after, chance] });

export const stopHere = (p: WinPlay, stop: WinStop): WinPlay => ({ ...p, stop });

/** Back to the turn that let the win go: that move and everything after it are gone. */
export function takeBack(p: WinPlay): WinPlay {
  const turn = p.stop?.turn;
  if (turn === undefined) return p;
  return { steps: p.steps.slice(0, 2 * turn), after: p.after.slice(0, turn), takebacks: p.takebacks + 1, stop: null };
}

/** The game has ended by itself (a mate, or a draw by the rules), and which move did it. Null: it goes on. */
export function stopOf(startFen: string, p: WinPlay, color: Color): WinStop | null {
  const end = endOf(startFen, p.steps, color);
  if (!end) return null;
  return end.won || end.how === 'fifty' ? end : { ...end, turn: hisMoves(p) - 1 };
}

/** Positions the engine searches: after every move of his, and before it says that a win is gone. */
export const LOOK = { first: 600_000, sure: 2_000_000, margin: 8 } as const;

/**
 * The engine's word on the move he has just made. `chance` gives his winning chance in a position (0..100). Near the line, or
 * under it, a longer look decides (`closer` tells the page), so no game is stopped by a hasty one. `slip`: the win is gone, and where.
 */
export async function judgeMove(startFen: string, p: WinPlay, chance: (fen: string, nodes: number) => Promise<number>, closer?: () => void): Promise<{ chance: number; slip: Slip | null }> {
  const fen = fenOf(startFen, p);
  const quick = await chance(fen, LOOK.first);
  if (quick >= WINIT.gone + LOOK.margin) return { chance: quick, slip: null };
  closer?.();
  const now = await chance(fen, LOOK.sure);
  if (now >= WINIT.gone) return { chance: now, slip: null };
  return { chance: now, slip: await findSlip(turnFens(startFen, p), now, (f) => chance(f, LOOK.sure)) };
}

/** What is saved of a stopped game. `startedAt` makes one record of one try, also after a move taken back. */
export function resultOf(task: WinTask, startedAt: number, p: WinPlay, now: number): WinResult | null {
  if (!p.stop) return null;
  return { id: `${task.id}:${startedAt}`, task: task.id, at: now, won: p.stop.won, how: p.stop.how, moves: hisMoves(p), takebacks: p.takebacks };
}
