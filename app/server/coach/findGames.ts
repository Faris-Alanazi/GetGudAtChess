// "Show me my last loss", "how do I do with the Caro-Kann", "the games I lost on the clock": his saved games by what he
// remembers of them. How many there are and how they went is counted over all of them; at most twenty are listed.
import type Anthropic from '@anthropic-ai/sdk';
import type { GameAnalysis, GameRecord, Result } from '../../src/contracts/types';
import { sanToWords } from '../../src/coach/protocol';
import type { Book } from '../../src/core/openings';
import { parseGame } from '../../src/core/pgn';
import { openingOf } from '../../src/eval/openings';
import { whyLost, type LossHow, type LossReason } from '../../src/eval/losses';
import { kindOf, type DecidedBy } from '../../src/eval/lossReport';
import { lossMove, lossTag } from '../../src/eval/lossWords';
import { countsForEvaluation } from '../../src/eval/matrix';
import { isSpotId, spotCoachLabel } from '../../src/eval/spots';
import { gameLabel, originOf } from '../../src/ui/games/origin';
import { dayArg, intArg, oneOf, r1, strArg, type Input } from './toolKit';

export const RESULTS = ['won', 'drawn', 'lost'] as const;
export const SPEEDS = ['bullet', 'blitz', 'rapid', 'daily'] as const;
export const COLORS = ['white', 'black'] as const;
export const LOST_BY = ['was_winning', 'one_big_mistake', 'small_mistakes', 'out_of_time', 'gave_up'] as const;
export const DECIDED_BY = ['safe', 'chance', 'threat', 'better'] as const satisfies readonly DecidedBy[];
export const ORDERS = ['newest', 'oldest', 'most_accurate', 'least_accurate', 'strongest_opponent'] as const;
export const MOST_GAMES = 20;
const USUAL = 8;

export const FIND_GAMES: Anthropic.Beta.BetaTool = {
  name: 'find_games',
  description: `The player's saved games by what is known of them: id, day, opponent, color, opening, result, how it ended, accuracy and, for a lost game, the one reason it was lost and the move. "found", "won", "drawn" and "lost" count every game that fits; "games" lists the first ${USUAL} of them, ${MOST_GAMES} at most. For "my last game", "what did I lose this week?", "how do I do against the Sicilian?", "my best game".`,
  input_schema: {
    type: 'object',
    properties: {
      result: { type: 'string', enum: [...RESULTS] },
      speed: { type: 'string', enum: [...SPEEDS] },
      color: { type: 'string', enum: [...COLORS], description: 'The color the player had.' },
      opening: { type: 'string', description: 'Its name or a part of it: "Caro-Kann", "French advance".' },
      opponent: { type: 'string', description: 'Their name or a part of it.' },
      from: { type: 'string', description: 'The first day, written 2026-12-01.' },
      to: { type: 'string', description: 'The last day.' },
      lost_by: { type: 'string', enum: [...LOST_BY], description: 'Lost games only. was_winning: a won game got away. one_big_mistake: still in the game until one move. small_mistakes: step by step. out_of_time: the clock ran out in a fine position. gave_up: resigned or left before it was lost.' },
      decided_by: { type: 'string', enum: [...DECIDED_BY], description: 'Lost games only, by the move that decided them. safe: their own move let something be taken, or mate. chance: they missed something they could have won. threat: they did not stop an attack that was already there. better: a weaker move.' },
      order: { type: 'string', enum: [...ORDERS], description: 'newest when left out. The accurate ones leave out very short games.' },
      limit: { type: 'integer', description: `How many are listed: ${USUAL} when left out, ${MOST_GAMES} at most.` },
    },
    additionalProperties: false,
  },
};

const DAY = 86_400_000;
export const RESULT_WORD: Record<Result, (typeof RESULTS)[number]> = { win: 'won', draw: 'drawn', loss: 'lost' };
const HOW: Record<Exclude<(typeof LOST_BY)[number], 'gave_up'>, LossHow> = { was_winning: 'slip', one_big_mistake: 'blow', small_mistakes: 'slide', out_of_time: 'time' };

const two = (n: number) => String(n).padStart(2, '0');
const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
/** "2026-12-21", on his computer's clock. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
/** "2026-12-21, 2 days ago" */
export function dayWords(at: number, now: number): string {
  const ago = Math.round((midnight(now) - midnight(at)) / DAY);
  return `${dayOf(at)}, ${ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : `${ago} days ago`}`;
}

/**
 * The coach counts a game's moves from its start (1 = the first move played). The saved analysis names a move by the game's own
 * ply, which is larger only in a game from a set-up position.
 */
export function stepIn(g: Pick<GameRecord, 'pgn'>, ply: number): number {
  if (!/\[FEN\s/.test(g.pgn)) return ply;
  try {
    const i = parseGame(g.pgn).moves.findIndex((m) => m.ply === ply);
    return i >= 0 ? i + 1 : ply;
  } catch {
    return ply;
  }
}

export interface Saved { games: GameRecord[]; analyses: Record<string, GameAnalysis>; book: Book | null; now: number }

/** The one move a lost game was lost by, when there is one. */
function theMove(g: GameRecord, why: LossReason) {
  const m = lossMove(why);
  return m && {
    ply: stepIn(g, m.ply), move_number: m.moveNumber, san: m.san, words: sanToWords(m.san),
    ...(m.spot && isSpotId(m.spot) ? { kind_of_mistake: spotCoachLabel(m.spot) } : {}),
  };
}

/** One game in a list: when, against whom, how it went, and why it was lost. */
export function gameRow(g: GameRecord, { analyses, book, now }: Omit<Saved, 'games'>) {
  const a = analyses[g.id];
  const why = a ? whyLost(g, a) : null;
  const move = why && theMove(g, why);
  return {
    game_id: g.id, when: dayWords(g.playedAt, now), kind: g.speed,
    ...(originOf(g) === 'chesscom' ? {} : { where: gameLabel(g) }),
    his_color: g.playerColor, opponent: `${g.opponentName}${g.opponentRating ? ` (${g.opponentRating})` : ''}`,
    ...(g.playerRating ? { his_rating: g.playerRating } : {}),
    result: RESULT_WORD[g.result], how_it_ended: g.termination,
    opening: openingOf(g, a, book) ?? 'unknown',
    analysed: !!a,
    ...(a ? { his_accuracy: r1(a.summary.accuracy) } : {}),
    ...(why ? { why_he_lost: lossTag(why), ...(move ? { the_move: move } : {}) } : {}),
    ...(countsForEvaluation(g) ? {} : { counts_in_his_evaluation: false }),
  };
}

/** The words that say which opening it is: "the Caro Kann, advance" and "Caro-Kann Defense: Advance Variation" are the same one. */
export const wordsOf = (s: string): string[] => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'\u2019]/g, '').split(/[^a-z0-9]+/)
  .filter((w) => w && !/^(the|opening|defen[cs]e|game|variation|line|against|with|my|an?)$/.test(w));

export function findGames(d: Saved, input: Input) {
  const { analyses, book } = d;
  const result = oneOf(input, 'result', RESULTS);
  const speed = oneOf(input, 'speed', SPEEDS);
  const color = oneOf(input, 'color', COLORS);
  const lostBy = oneOf(input, 'lost_by', LOST_BY);
  const decidedBy = oneOf(input, 'decided_by', DECIDED_BY);
  const order = oneOf(input, 'order', ORDERS) ?? 'newest';
  const opening = wordsOf(strArg(input, 'opening', 60, false) ?? '');
  const opponent = strArg(input, 'opponent', 60, false)?.toLowerCase();
  const from = dayArg(input, 'from') ?? -Infinity;
  const to = dayArg(input, 'to');
  // the last day counts to its end, also on a day the clocks change
  const until = to === undefined ? Infinity : new Date(to).setDate(new Date(to).getDate() + 1);
  const limit = input.limit === undefined ? USUAL : intArg(input, 'limit', 1, MOST_GAMES);

  const why = (g: GameRecord) => (analyses[g.id] ? whyLost(g, analyses[g.id]) : null);
  const isOpening = (g: GameRecord) => {
    const have = new Set(wordsOf(`${openingOf(g, analyses[g.id], book) ?? ''} ${g.openingName ?? ''}`));
    return opening.every((w) => have.has(w));
  };
  const about = d.games.filter((g) => (!result || RESULT_WORD[g.result] === result) && (!speed || g.speed === speed) && (!color || g.playerColor === color)
    && g.playedAt >= from && g.playedAt < until && (!opponent || g.opponentName.toLowerCase().includes(opponent)) && (!opening.length || isOpening(g)));
  const byReason = !!(lostBy || decidedBy);
  const all = !byReason ? about : about.filter((g) => {
    const w = why(g);
    return !!w && (!lostBy || (lostBy === 'gave_up' ? w.gaveUp : w.how === HOW[lostBy])) && (!decidedBy || kindOf(w) === decidedBy);
  });
  const unread = byReason ? about.filter((g) => g.result === 'loss' && !analyses[g.id]).length : 0;

  const count = (r: Result) => all.filter((g) => g.result === r).length;
  // how well a game was played says something only when it is long enough, and played without help
  const accuracy = (g: GameRecord) => analyses[g.id]!.summary.accuracy;
  const listed = (/accurate/.test(order) ? all.filter((g) => analyses[g.id] && countsForEvaluation(g)) : order === 'strongest_opponent' ? all.filter((g) => g.opponentRating) : [...all])
    .sort((a, b) => (order === 'most_accurate' ? accuracy(b) - accuracy(a) : order === 'least_accurate' ? accuracy(a) - accuracy(b)
      : order === 'strongest_opponent' ? b.opponentRating! - a.opponentRating! : order === 'oldest' ? a.playedAt - b.playedAt : 0) || b.playedAt - a.playedAt)
    .slice(0, limit);
  return {
    found: all.length, won: count('win'), drawn: count('draw'), lost: count('loss'),
    ...(unread ? { lost_games_not_analysed_yet: unread } : {}),
    order, games: listed.map((g) => gameRow(g, d)),
  };
}
