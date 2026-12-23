// Weak spots: the costly moves of the saved games, grouped by their precise kind (core/spots.ts) and ranked by
// what each kind costs per game. A kind is named after the question that would have caught it and what was missed,
// so the list says what to look for, not only that something went wrong. A move that was not safe itself is filed
// under Threat? and carries the shield (Safe?, the line that ends every step); its saved id still starts "safe.".
import type { GameAnalysis, GameRecord, LeakCause, LedgerEvent, ProfileSpeed, SpotId } from '../contracts/types';
import { RECENCY } from '../contracts/config';
import { EVENTS_VERSION } from '../core/events';
import { FRAMEWORK, groupOfSpot, type LineId } from '../framework/lines';
import { eligibleGames, weightsFor } from './matrix';
import { LEAK_NAMES } from './names';

export interface SpotInfo {
  id: SpotId;
  /** The question that would have caught it. */
  line: LineId;
  /** The move played was not safe itself: the shield tag "Safe?" goes with it. */
  shield: boolean;
  /** The word of that question it belongs to ("Chance?" only). */
  word?: string;
  /** A few words, no full stop: "Moving a piece where it gets taken". */
  name: string;
  /** True for a pattern that can be seen on the board; false for "only the engine's line" and calm weaker moves. */
  named: boolean;
}

const spot = (id: SpotId, name: string, opts: { word?: string; named?: boolean } = {}): SpotInfo => ({
  id, ...groupOfSpot(id), name, named: opts.named ?? true, ...(opts.word ? { word: opts.word } : {}),
});

/** Every kind, in the order of the questions: Threat? (then the moves that were not safe, with the shield), Chance?, Better?. */
export const SPOT_LIST: SpotInfo[] = [
  spot('threat.ignored', 'Leaving an attacked piece'),
  spot('safe.mate', 'Allowing checkmate'),
  spot('safe.into_take', 'Moving a piece where it gets taken'),
  spot('safe.exposed', 'Leaving another piece open to be taken'),
  spot('safe.fork', 'Allowing a fork'),
  spot('safe.check', 'Allowing a check that wins a piece'),
  spot('safe.trapped', 'Allowing an attack that wins a piece'),
  spot('safe.guard_taken', 'Letting them take the guard of a piece'),
  spot('safe.pawn_through', 'Letting a pawn become a queen'),
  spot('safe.later', 'Losing material in other ways', { named: false }),
  spot('chance.mate', 'Missing checkmate', { word: 'Check' }),
  spot('chance.free_piece', 'Not taking a free piece', { word: 'Take' }),
  spot('chance.trade', 'Missing a winning trade', { word: 'Take' }),
  spot('chance.fork', 'Missing a fork', { word: 'Attack' }),
  spot('chance.check', 'Missing a check that wins a piece', { word: 'Check' }),
  spot('chance.attack', 'Missing an attack that wins a piece', { word: 'Attack' }),
  spot('chance.wrong_piece', 'Taking with the wrong piece', { word: 'Take' }),
  spot('chance.later', 'Missing a win a few moves deep', { named: false }),
  spot('better.opening', 'Weaker moves in the opening', { named: false }),
  spot('better.endgame', 'Weaker moves in the endgame', { named: false }),
  spot('better.winning', 'Letting a winning game slip', { named: false }),
  spot('better.calm', 'Weaker calm moves', { named: false }),
];

export const SPOT_ORDER: SpotId[] = SPOT_LIST.map((s) => s.id);
export const SPOTS = Object.fromEntries(SPOT_LIST.map((s) => [s.id, s])) as Record<SpotId, SpotInfo>;

export const isSpotId = (s: string): s is SpotId => Object.hasOwn(SPOTS, s);

/** The question's name ("Threat?") of a kind. */
export const spotQuestion = (id: SpotId): string => FRAMEWORK.find((l) => l.id === SPOTS[id].line)!.name;

/** "Threat? Moving a piece where it gets taken": on screen, where the shield tag says the rest. */
export const spotLabel = (id: SpotId): string => `${spotQuestion(id)} ${SPOTS[id].name}`;

/**
 * For the coach and the audit scripts, which have no shield tag: "Threat? Moving a piece where it gets taken (Safe?)".
 * The marker comes last, so the coach's sentence splitter never cuts the label after a question mark.
 */
export const spotCoachLabel = (id: SpotId): string => `${spotLabel(id)}${SPOTS[id].shield ? ' (Safe?)' : ''}`;

/** The name of something a puzzle rush can aim at: a weak spot, or (old links and saved runs) a broad cause. */
export const focusName = (k: SpotId | LeakCause): string => (isSpotId(k) ? SPOTS[k].name : LEAK_NAMES[k].name);

/** The colour-and-name line of a weak spot's question ("Threat?"), for a dot in front of it. */
export const spotLine = (id: SpotId) => FRAMEWORK.find((l) => l.id === SPOTS[id].line)!;

export interface SpotLeak {
  spot: SpotId;
  info: SpotInfo;
  /** Winning-chance points lost per game to this kind. */
  costPerGame: number;
  /** Its part of everything lost, in percent. */
  share: number;
  n: number;
  /** Up to three costly examples from the latest games. */
  exampleEventIds: string[];
}

/** True when the saved analysis was counted with the current rules, so its costly moves carry their kind. */
const isCurrent = (a: GameAnalysis | undefined): a is GameAnalysis => !!a && a.eventsVersion === EVENTS_VERSION;

/** The counted games (analysed, blitz or rapid, long enough, not coached) whose analysis follows the current rules. */
export function countedGames(games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed): GameRecord[] {
  return eligibleGames(games, analyses, speed).filter((g) => isCurrent(analyses[g.id]));
}

/** How many counted games still wait to be counted again with the current rules (store/opponentSides.ts does it). */
export function spotsWaiting(games: GameRecord[], analyses: Record<string, GameAnalysis>): number {
  return eligibleGames(games, analyses, 'all').filter((g) => !isCurrent(analyses[g.id])).length;
}

/**
 * Kinds of costly move, costliest per game first. `named`: only kinds with a pattern to see (the share is still
 * a share of everything lost). Recent games count more unless `weighted` is false.
 */
export function topSpots(
  games: GameRecord[], analyses: Record<string, GameAnalysis>,
  opts: { speed: ProfileSpeed; weighted?: boolean; limit?: number; named?: boolean },
): SpotLeak[] {
  const counted = countedGames(games, analyses, opts.speed);
  const W = weightsFor(counted, opts.weighted ?? true, RECENCY.halfLifeGames);
  let totalW = 0;
  let totalCost = 0;
  const by = new Map<SpotId, { cost: number; events: LedgerEvent[] }>();
  for (const g of counted) {
    const w = W.get(g.id) ?? 1;
    totalW += w;
    for (const e of analyses[g.id].ledger) {
      totalCost += w * e.cost;
      if (!e.spot || !isSpotId(e.spot)) continue;
      const entry = by.get(e.spot) ?? { cost: 0, events: [] };
      entry.cost += w * e.cost;
      entry.events.push(e);
      by.set(e.spot, entry);
    }
  }
  let out: SpotLeak[] = [...by.entries()].map(([id, { cost, events }]) => {
    const recent = [...events].sort((a, b) => b.playedAt - a.playedAt || b.ply - a.ply).slice(0, 30);
    return {
      spot: id,
      info: SPOTS[id],
      costPerGame: totalW > 0 ? cost / totalW : 0,
      share: totalCost > 0 ? (100 * cost) / totalCost : 0,
      n: events.length,
      exampleEventIds: recent.sort((a, b) => b.cost - a.cost).slice(0, 3).map((e) => e.id),
    };
  });
  if (opts.named) out = out.filter((s) => s.info.named);
  out.sort((a, b) => b.costPerGame - a.costPerGame || SPOT_ORDER.indexOf(a.spot) - SPOT_ORDER.indexOf(b.spot));
  return opts.limit !== undefined ? out.slice(0, opts.limit) : out;
}

/** How many of the latest games "now" is made of: 100, because habits last long. */
export const FOCUS_RECENT = 100;
/** The fewest earlier games that still give a fair "before" number. */
export const FOCUS_MIN_BEFORE = 20;

export interface FocusSpot { leak: SpotLeak; before: number | null }

/**
 * What to work on first: the three costliest named kinds over the latest 100 counted games, each with what the
 * same kind cost per game before those 100 (null with fewer than 20 earlier games, 0 when it never came up).
 * Every game counts the same here, so the two numbers can be compared.
 */
export function focusSpots(games: GameRecord[], analyses: Record<string, GameAnalysis>): FocusSpot[] {
  const counted = [...countedGames(games, analyses, 'all')].sort((a, b) => b.playedAt - a.playedAt);
  const recent = counted.slice(0, FOCUS_RECENT);
  const earlier = counted.slice(FOCUS_RECENT);
  if (!recent.length) return [];
  const now = topSpots(recent, analyses, { speed: 'all', weighted: false, named: true, limit: 3 });
  const then = earlier.length >= FOCUS_MIN_BEFORE
    ? new Map(topSpots(earlier, analyses, { speed: 'all', weighted: false }).map((s) => [s.spot, s.costPerGame]))
    : null;
  return now.map((leak) => ({ leak, before: then ? (then.get(leak.spot) ?? 0) : null }));
}

/** How many games the weak-spot lists look at: the counted games of the speed, at most the latest 100. */
export function focusGames(games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed = 'all'): number {
  return Math.min(countedGames(games, analyses, speed).length, FOCUS_RECENT);
}

/** The latest FOCUS_RECENT counted games of a speed, newest first: the games "now" is made of. */
export function recentGames(games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed = 'all'): GameRecord[] {
  return [...countedGames(games, analyses, speed)].sort((a, b) => b.playedAt - a.playedAt).slice(0, FOCUS_RECENT);
}

/**
 * The weak spots now: costliest per game over the latest 100 counted games of the speed, every game counting the same.
 * My mistakes and today's round (Train), the weak spots on Progress and the coach all read this one window, so they always name
 * the same kinds with the same numbers.
 */
export function recentSpots(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, opts: { speed: ProfileSpeed; named?: boolean; limit?: number },
): SpotLeak[] {
  return topSpots(recentGames(games, analyses, opts.speed), analyses, { speed: opts.speed, weighted: false, named: opts.named, limit: opts.limit });
}
