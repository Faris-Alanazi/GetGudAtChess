// "Why do I lose?" for a whole period: every lost blitz or rapid game with its one reason (eval/losses.ts), counted.
// The page shows these numbers and words as they are; the coach's player file reads the same ones.
import type { GameAnalysis, GameRecord, Phase, ProfileSpeed } from '../contracts/types';
import { addMonths } from './forecast';
import { whyLost, type LossHow, type LossReason } from './losses';
import { countsForEvaluation } from './matrix';

export interface LostGame { game: GameRecord; why: LossReason }

/** What kind of move decided a game: the group of its weak spot (eval/spots.ts). */
export type DecidedBy = 'safe' | 'threat' | 'chance' | 'better';

export interface LossReport {
  /** The lost games of the period that are analysed, newest first. */
  lost: LostGame[];
  /** Lost games of the period that wait for their analysis: not counted anywhere below. */
  unread: number;
  /** The four reasons, the biggest first. `share`: percent of the lost games. */
  groups: { how: LossHow; games: LostGame[]; share: number }[];
  /** The games one move decided (a win that got away, or one big mistake): what `kinds` and `phases` are about. */
  decided: LostGame[];
  /** The kind of that move, the biggest first. `share`: percent of `decided`; now and then a move has no kind, so they may not add up to 100. */
  kinds: { kind: DecidedBy; n: number; share: number }[];
  /** The part of the game it was played in, in the order of a game. */
  phases: { phase: Phase; n: number; share: number }[];
  /** Games he resigned although they were not lost. */
  gaveUp: LostGame[];
}

const HOWS: LossHow[] = ['slip', 'blow', 'slide', 'time'];
const KINDS: DecidedBy[] = ['safe', 'chance', 'threat', 'better'];
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];

/** The same day and hour some months earlier. */
export const monthsBack = (now: number, months: number): number => addMonths(now, -months);

/** The kind of the move that decided a game: "safe" for safe.fork; undefined when nothing names it. */
export const kindOf = (why: LossReason): DecidedBy | undefined => why.decider?.spot?.split('.')[0] as DecidedBy | undefined;

export function lossReport(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, opts: { speed: ProfileSpeed; from?: number; to?: number },
): LossReport {
  const inPeriod = games.filter((g) => g.result === 'loss' && countsForEvaluation(g) && (opts.speed === 'all' || g.speed === opts.speed)
    && g.playedAt >= (opts.from ?? -Infinity) && g.playedAt < (opts.to ?? Infinity));
  const lost: LostGame[] = [];
  let unread = 0;
  for (const game of inPeriod) {
    const a = analyses[game.id];
    const why = a ? whyLost(game, a) : null;
    if (why) lost.push({ game, why });
    else unread++;
  }
  lost.sort((a, b) => b.game.playedAt - a.game.playedAt);
  const share = (n: number, of: number) => (of > 0 ? (100 * n) / of : 0);

  const groups = HOWS.map((how) => {
    const list = lost.filter((x) => x.why.how === how);
    return { how, games: list, share: share(list.length, lost.length) };
  }).sort((a, b) => b.games.length - a.games.length);

  const decided = lost.filter((x) => x.why.decider);
  const kinds = KINDS.map((kind) => {
    const n = decided.filter((x) => kindOf(x.why) === kind).length;
    return { kind, n, share: share(n, decided.length) };
  }).filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
  const phases = PHASES.map((phase) => {
    const n = decided.filter((x) => x.why.decider?.phase === phase).length;
    return { phase, n, share: share(n, decided.length) };
  });
  return { lost, unread, groups, decided, kinds, phases, gaveUp: lost.filter((x) => x.why.gaveUp) };
}

/** Fewer lost games than this show no pattern: they are listed, but nothing is said about them. */
export const LOSS_MIN = 10;

const ENDING: Record<LossHow, string> = {
  slip: 'were games you were winning',
  blow: 'came from one big mistake',
  slide: 'came from many small mistakes',
  time: 'were on the clock, in a position that was fine',
};

/** A share in words a person would use, never more than it is: 40% is "4 in 10", not "most", and 46% is "about half". */
function partWords(share: number): string {
  if (share >= 55) return 'Most';
  if (share >= 50) return 'Half';
  if (share >= 45) return 'About half';
  if (share >= 37) return '4 in 10';
  if (share >= 29) return '1 in 3';
  return '1 in 4';
}

/** The answer to "why do I lose?" in one sentence: the biggest reason and how big it really is. */
export function lossHeadline(r: LossReport): string {
  const n = r.lost.length;
  if (!n) return 'No lost games here.';
  if (n < LOSS_MIN) return `${n} lost game${n === 1 ? '' : 's'} so far. That is too few to see a pattern.`;
  return `${partWords(r.groups[0].share)} of your losses ${ENDING[r.groups[0].how]}.`;
}
