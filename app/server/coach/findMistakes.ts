// "Show me a fork I missed", "what was my worst mistake this week": his costly moves over all his games, with the checked reason
// of each. It looks at the games his evaluation counts, as every number of the Progress page does.
import type Anthropic from '@anthropic-ai/sdk';
import { Chess, type Square } from 'chess.js';
import type { GameRecord, LedgerEvent, MoveRecord } from '../../src/contracts/types';
import { whyLost } from '../../src/eval/losses';
import { SPOTS, SPOT_ORDER, countedGames, recentGames, spotCoachLabel, spotsWaiting } from '../../src/eval/spots';
import { LEAK_NAMES } from '../../src/eval/names';
import { RESULT_WORD, dayWords, stepIn, type Saved } from './findGames';
import { boolArg, dayArg, intArg, moveWords, oneOf, r1, stillCounting, whyLines, type Input } from './toolKit';

export const MISTAKE_ORDERS = ['newest', 'costliest'] as const;
export const MISTAKE_SPEEDS = ['blitz', 'rapid'] as const;
export const MOST_MISTAKES = 8;
const USUAL = 4;

export const FIND_MISTAKES: Anthropic.Beta.BetaTool = {
  name: 'find_mistakes',
  description: `The player's costly moves over all their blitz and rapid games, each with its game, the move, the better one, the kind of mistake, what it cost, and the reason on the board in checked steps. "found" counts all that fit; the first ${USUAL} are listed. For "do I do this often?", "show me a fork I missed", "what was my worst mistake this week?". A game that is open beside you is left out.`,
  input_schema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: [...SPOT_ORDER], description: `One kind of mistake. ${SPOT_ORDER.map((k) => `${k}: ${SPOTS[k].name}`).join('. ')}.` },
      decided_the_game: { type: 'boolean', description: 'true: only the moves that lost a game.' },
      speed: { type: 'string', enum: [...MISTAKE_SPEEDS], description: 'Both when left out.' },
      from: { type: 'string', description: 'The first day, written 2026-12-01. Left out: the latest 100 games.' },
      order: { type: 'string', enum: [...MISTAKE_ORDERS], description: 'newest when left out.' },
      limit: { type: 'integer', description: `How many are listed: ${USUAL} when left out, ${MOST_MISTAKES} at most.` },
    },
    additionalProperties: false,
  },
};

/** What the best move would have taken there was a pawn. */
const aPawn = (e: Pick<LedgerEvent, 'bestUci' | 'fenBefore'>): boolean => !!e.bestUci && new Chess(e.fenBefore).get(e.bestUci.slice(2, 4) as Square)?.type === 'p';

/** What kind of mistake it was, in the words of the player file. "A free piece" of one certain move that was a pawn is called a pawn. */
export function kindName(e: Pick<LedgerEvent, 'spot' | 'cause' | 'bestUci' | 'fenBefore'>): string {
  if (!e.spot) return LEAK_NAMES[e.cause].name;
  const name = spotCoachLabel(e.spot);
  return e.spot === 'chance.free_piece' && aPawn(e) ? name.replace('a free piece', 'a free pawn') : name;
}

/** The reason on the board, in checked steps, for a costly move of his. */
export const wentWrong = (m: MoveRecord, e?: LedgerEvent) => whyLines({
  fenBefore: m.fenBefore, uci: m.uci, refutation: e?.refutation?.length ? e.refutation : m.refutation,
  bestLine: m.lines?.[0]?.pv ?? (m.bestUci ? [m.bestUci] : undefined), mine: m.isPlayer,
});

/** `open`: the game he is looking at, which is not one of his other games. */
export function findMistakes(d: Saved, input: Input, open?: string) {
  const { games, analyses, now } = d;
  const kind = oneOf(input, 'kind', SPOT_ORDER);
  const speed = oneOf(input, 'speed', MISTAKE_SPEEDS) ?? 'all';
  const order = oneOf(input, 'order', MISTAKE_ORDERS) ?? 'newest';
  const from = dayArg(input, 'from');
  const decided = boolArg(input, 'decided_the_game');
  const limit = input.limit === undefined ? USUAL : intArg(input, 'limit', 1, MOST_MISTAKES);

  const looked = from === undefined ? recentGames(games, analyses, speed) : countedGames(games, analyses, speed).filter((g) => g.playedAt >= from);
  const decidedBy = (g: GameRecord) => whyLost(g, analyses[g.id])?.decider?.ply;
  const hits = looked.filter((g) => g.id !== open).flatMap((g) => {
    const ply = decided ? decidedBy(g) : undefined;
    return analyses[g.id].ledger.filter((e) => (!kind || e.spot === kind) && (!decided || e.ply === ply)).map((e) => ({ g, e }));
  });
  hits.sort((x, y) => (order === 'costliest' ? y.e.cost - x.e.cost : 0) || y.g.playedAt - x.g.playedAt || y.e.cost - x.e.cost);
  return {
    looked_at: `his ${from === undefined ? 'latest ' : ''}${looked.length} ${speed === 'all' ? 'blitz and rapid' : speed} games${from === undefined ? '' : ` since ${String(input.from)}`}`,
    ...stillCounting(spotsWaiting(games, analyses)),
    found: hits.length, in_games: new Set(hits.map((h) => h.g.id)).size, order,
    mistakes: hits.slice(0, limit).map(({ g, e }) => {
      const a = analyses[g.id];
      const m = a.moves.find((x) => x.ply === e.ply);
      const steps = m && wentWrong(m, e);
      return {
        game_id: g.id, when: dayWords(g.playedAt, now), kind_of_game: g.speed, his_color: g.playerColor, opponent: g.opponentName, result: RESULT_WORD[g.result],
        ply: stepIn(g, e.ply), move_number: m?.moveNumber ?? Math.ceil(e.ply / 2),
        he_played: moveWords(e.playedSan), ...(e.bestSan ? { better_move: moveWords(e.bestSan) } : {}),
        kind_of_mistake: kindName(e), winning_chance_lost: r1(e.cost),
        ...(decidedBy(g) === e.ply ? { decided_the_game: true } : {}),
        ...(steps ? { what_went_wrong: steps } : {}),
        fen_before: e.fenBefore,
      };
    }),
  };
}
