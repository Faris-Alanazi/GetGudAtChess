// The filters of the games list (My games), kept in the address: /games?result=loss&why=slip. So Back from a game finds
// the list as he left it, and another page can link to a part of it. "all" is not written.
import type { GameRecord, Result, Speed } from '../../contracts/types';
import type { LossHow } from '../../eval/losses';
import { matchesOrigin, type OriginFilter } from './origin';

export interface GameFilters {
  /** Where the game came from. */
  from: OriginFilter;
  speed: 'all' | Speed;
  result: 'all' | Result;
  /** Why it was lost; only among the losses. */
  why: 'all' | LossHow;
}

const WORDS: { [K in keyof GameFilters]: readonly GameFilters[K][] } = {
  from: ['chesscom', 'here', 'hand'],
  speed: ['blitz', 'rapid', 'bullet', 'daily'],
  result: ['win', 'loss', 'draw'],
  why: ['slip', 'blow', 'slide', 'time'],
};

function word<K extends keyof GameFilters>(q: URLSearchParams, name: K): GameFilters[K] | 'all' {
  const v = q.get(name) as GameFilters[K] | null;
  return v !== null && WORDS[name].includes(v) ? v : 'all';
}

export function readFilters(q: URLSearchParams): GameFilters {
  const result = word(q, 'result');
  return { from: word(q, 'from'), speed: word(q, 'speed'), result, why: result === 'loss' ? word(q, 'why') : 'all' };
}

/** The address with one filter changed; everything else in it stays. */
export function withFilter<K extends keyof GameFilters>(q: URLSearchParams, name: K, value: GameFilters[K]): URLSearchParams {
  const next = new URLSearchParams(q);
  if (value === 'all') next.delete(name);
  else next.set(name, value);
  if (name === 'result' && value !== 'loss') next.delete('why');
  return next;
}

/** `why`: the reason this game was lost, when it was lost and is analysed. */
export function matches(g: GameRecord, f: GameFilters, why: LossHow | undefined): boolean {
  return (
    matchesOrigin(g, f.from) &&
    (f.speed === 'all' || g.speed === f.speed) &&
    (f.result === 'all' || g.result === f.result) &&
    (f.why === 'all' || why === f.why)
  );
}
