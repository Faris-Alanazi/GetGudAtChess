// The addresses of the practice sessions, and the one helper that writes such links (puzzlesLink). Where the old practice
// pages lead now stands in ui/nav.ts.
//   /train/puzzles?mode=mistakes&start=1            that kind of practice, at once
//   /train/puzzles?aim=chance.fork                  ten items on that weak spot, at once
//   /train/puzzles?mode=rush&clock=clock3&start=1   a rush on that clock, at once
//   /train/rush, /train/rush?aim=chance.fork        Puzzle rush, to choose the clock: none runs because a page was opened
//   /train/puzzles                                  nothing to begin: it leads to the Train page
import { parseFocus } from '../../rush/themes';
import type { FocusKey, RushMode } from '../../rush/types';
import type { TrainerItem, TrainerMode } from '../../trainer/types';

export const PUZZLES = '/train/puzzles';
export const RUSH = '/train/rush';
const MODES: TrainerMode[] = ['today', 'aim', 'rush', 'mistakes', 'puzzles', 'safe', 'look'];
/** The clocks of a rush, in the order they are offered. */
export const CLOCKS: RushMode[] = ['clock5', 'clock3', 'noclock'];

export interface PuzzlesAddress {
  /** The kind of practice the link names; null: none. */
  mode: TrainerMode | null;
  aims: FocusKey[];
  /** The clock of a rush. */
  clock: RushMode;
  /** It begins at once: every kind but a rush, whose clock he chooses first. */
  start: boolean;
}

/** `start` and `clock` are only asked for with a rush: everything else begins at once. */
export function puzzlesLink(a: { mode?: TrainerMode | null; aims?: readonly FocusKey[]; clock?: RushMode; start?: boolean } = {}): string {
  const aim = a.aims?.length ? `aim=${a.aims.join(',')}` : '';
  const to = (path: string, ...parts: string[]) => {
    const query = parts.filter(Boolean).join('&');
    return query ? `${path}?${query}` : path;
  };
  if (a.mode === 'rush') return a.start ? to(PUZZLES, 'mode=rush', `clock=${a.clock ?? CLOCKS[0]}`, aim, 'start=1') : to(RUSH, aim);
  if (!a.mode || a.mode === 'aim') return aim ? to(PUZZLES, aim) : '/';
  return to(PUZZLES, `mode=${a.mode}`, aim, 'start=1');
}

/** The weak spots an address names (`focus`: how the oldest links to Puzzle rush wrote them). */
export function aimsIn(search: string): FocusKey[] {
  const q = new URLSearchParams(search);
  return parseFocus(q.get('aim') ?? q.get('focus')) ?? [];
}

export function readAddress(search: string): PuzzlesAddress {
  const q = new URLSearchParams(search);
  const aims = aimsIn(search);
  const named = q.get('mode');
  const mode = MODES.find((m) => m === named) ?? (named === null && aims.length ? 'aim' : null);
  const clock = CLOCKS.find((c) => c === q.get('clock')) ?? CLOCKS[0];
  if (mode === null || (mode === 'aim' && !aims.length)) return { mode: null, aims: [], clock, start: false };
  return { mode, aims, clock, start: mode !== 'rush' || q.get('start') === '1' };
}

/** Where an item stands in one of his games: the game, and the half-move it is about; null for a puzzle from the collection. */
export function placeOf(it: TrainerItem): { gameId: string; ply: number } | null {
  if (it.kind === 'look') return { gameId: it.stretch.gameId, ply: it.stretch.moves[0].ply };
  const at = it.kind === 'safe' ? it.round : it.puzzle;
  return at.gameId && at.ply !== undefined ? { gameId: at.gameId, ply: at.ply } : null;
}

/** That moment in his game: the position he had to think about, or for board vision the move he looked at. */
export function gameLink(it: TrainerItem): string | null {
  const at = placeOf(it);
  return at && `/games/${at.gameId}?ply=${it.kind === 'look' ? at.ply : Math.max(0, at.ply - 1)}`;
}
