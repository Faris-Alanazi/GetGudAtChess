// Counts one game again away from the page, so the page never stutters (about a third of a second a game): the player's
// events and the opponent's side, with the current rules.
import type { GameRecord, MoveRecord } from '../contracts/types';
import { recount } from './opponent';

interface Job { id: string; game: GameRecord; moves: MoveRecord[] }

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, game, moves } = e.data;
  try {
    (self as unknown as Worker).postMessage({ id, counted: recount(game, moves) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
