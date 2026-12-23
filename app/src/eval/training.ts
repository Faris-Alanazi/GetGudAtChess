// "Is my training working?" on the Progress page: for every kind of mistake he trained, how often it came up in his real games
// before he began and since. "Less often" and "more often" are only said when the change passes the chance test
// (eval/chance.ts) and the clock allows it (eval/sameClock.ts); with only a few games since, it is too early to say.
import type { GameAnalysis, GameRecord, LedgerEvent, SpotId, VisionAttempt } from '../contracts/types';
import type { RushRun } from '../rush/types';
import type { TrainerAnswer } from '../trainer/types';
import { chanceOfChange, realChanges, type ChanceGame } from './chance';
import { clockAllows, clockChange } from './sameClock';
import { LEAK_NAMES } from './names';
import { FOCUS_MIN_BEFORE, FOCUS_RECENT, SPOTS, countedGames, isSpotId } from './spots';

/** Fewer practice items than this on one kind of mistake is not training yet. */
export const TRAINED_MIN = 10;
/** The fewest games on each side that can say anything. */
export const EFFECT_MIN = FOCUS_MIN_BEFORE;
/**
 * How often luck alone may make the list speak (all its lines together) when he looks at it once. Stricter than the usual
 * 1 in 20, because he looks again after every playing day and each look is a new try for luck: on real games with the
 * days shuffled, 1 in 20 at each look became 1 in 5 over the next 100 games; 1 in 100 stays at about 1 in 15.
 */
export const EFFECT_LEVEL = 0.01;

/** 'vision': Board vision, which is about pieces left without protection of any kind. */
export type TrainedId = SpotId | 'vision';
export interface Trained { id: TrainedId; since: number; last: number; items: number }
/** The mistake a training is about, as every list names it. */
export const trainedName = (id: TrainedId): string => (id === 'vision' ? `${LEAK_NAMES.hung_piece.name} (Board vision)` : SPOTS[id].name);

/** What he practised, the most practised first. A rush from before the trainer counts for what it aimed at. */
export function trainedKinds(runs: RushRun[], answers: TrainerAnswer[], looks: VisionAttempt[]): Trained[] {
  const by = new Map<TrainedId, Trained>();
  const add = (id: TrainedId, at: number, items: number) => {
    const t = by.get(id);
    if (!t) by.set(id, { id, since: at, last: at, items });
    else {
      t.since = Math.min(t.since, at);
      t.last = Math.max(t.last, at);
      t.items += items;
    }
  };
  for (const a of answers) if (a.spot && isSpotId(a.spot)) add(a.spot, a.at, 1);
  // the trainer's own rushes carry `start`: every puzzle of theirs is an answer already
  for (const r of runs) {
    const spots = r.start === undefined && r.items.length ? r.focus.filter((k): k is SpotId => isSpotId(k)) : [];
    for (const s of spots) add(s, r.at, r.items.length / spots.length);
  }
  for (const v of looks) add('vision', v.at, 1);
  return [...by.values()].filter((t) => t.items >= TRAINED_MIN).sort((a, b) => b.items - a.items || b.last - a.last);
}

export interface Effect {
  trained: Trained;
  speed: 'blitz' | 'rapid';
  /** How often it came up, times in 10 games: the last 100 games before he began (null: too few), and the last 100 since. */
  before: { games: number; rate: number } | null;
  after: { games: number; rate: number };
  /** early: too few games since. new: too few games before to compare with. open: compared, and it can still be luck. */
  verdict: 'early' | 'new' | 'open' | 'less' | 'more';
  /** early: how many more games it takes. */
  missing: number;
}

const isIt = (id: TrainedId) => (e: LedgerEvent) => (id === 'vision' ? e.cause === 'hung_piece' : e.spot === id);

/** What he trained against his real games of one speed. All lines are judged together: each one is another try for luck. */
export function trainingEffects(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, trained: Trained[], speed: 'blitz' | 'rapid',
): Effect[] {
  const mine = [...countedGames(games, analyses, speed)].sort((a, b) => a.playedAt - b.playedAt);
  const rows = trained.map((t) => {
    const hit = isIt(t.id);
    const list = (l: GameRecord[]): ChanceGame[] => l.map((g) => ({ at: g.playedAt, parts: [[analyses[g.id].ledger.filter(hit).length, 1]] }));
    const rate = (l: ChanceGame[]) => (l.length ? (10 * l.reduce((s, g) => s + g.parts[0]![0], 0)) / l.length : 0);
    const pre = mine.filter((g) => g.playedAt < t.since).slice(-FOCUS_RECENT);
    const post = mine.filter((g) => g.playedAt >= t.since).slice(-FOCUS_RECENT);
    const a = list(pre), b = list(post);
    const enough = pre.length >= EFFECT_MIN && post.length >= EFFECT_MIN;
    return {
      t, pre, post, from: rate(a), to: rate(b), enough,
      luck: enough ? chanceOfChange(a, b, 1, { shuffles: 1999 })[0] : 1,
    };
  });
  const judged = rows.filter((r) => r.enough);
  const real = realChanges(judged.map((r) => r.luck), EFFECT_LEVEL);
  return rows.map((r): Effect => {
    const sure = r.enough && real[judged.indexOf(r)] && clockAllows(clockChange(r.pre, r.post), r.to < r.from);
    return {
      trained: r.t, speed,
      before: r.pre.length >= EFFECT_MIN ? { games: r.pre.length, rate: r.from } : null,
      after: { games: r.post.length, rate: r.to },
      verdict: r.post.length < EFFECT_MIN ? 'early' : r.pre.length < EFFECT_MIN ? 'new' : !sure ? 'open' : r.to < r.from ? 'less' : 'more',
      missing: Math.max(0, EFFECT_MIN - r.post.length),
    };
  });
}
