// The tools of an open talk about his chess. There is no board on the page: the coach opens any of his games by its id, looks at
// any position, and shows one beside the words (show_position). The game that is talked about is remembered, so that "and the
// move after it?" needs no name.
import type Anthropic from '@anthropic-ai/sdk';
import type { Color } from '../../src/contracts/types';
import { notationToWords, sanToWords, type CoachAction } from '../../src/coach/protocol';
import { namesAlong } from '../../src/course/names';
import { START_FEN } from '../../src/course/trainer';
import { serverBook } from './book';
import { describePosition } from './check';
import { posKey } from './drawing';
import { COLORS } from './findGames';
import { gameBits, type GameBits } from './game';
import { gameOverview, moveDetails } from './gameTools';
import { attackersTool, evaluateMove, evaluatePosition, listThreats, readMove } from './positionTools';
import { readerFor } from './reader';
import { addLine, report, type CoachSessionRecord } from './session';
import { hisSide } from './sides';
import { Refusal, SIDE, act, fenArg, intArg, movesArg, oneOf, setView, strArg, type Handler, type Input } from './toolKit';

export const SHOW_POSITION: Anthropic.Beta.BetaTool = {
  name: 'show_position',
  description: 'Show the player a position on a small board beside your words. One of three ways: a place in one of their games (game_id and ply), the position after the first moves of an opening (moves), or any position (fen). What you say next is read against it. At most two in one answer.',
  input_schema: {
    type: 'object',
    properties: {
      game_id: { type: 'string', description: 'One of the player\'s games. Left out: the game you looked at last.' },
      ply: { type: 'integer', description: 'The move of that game, as the tools count it.' },
      when: { type: 'string', enum: ['before', 'after'], description: 'before: the position the player had to think about. after (the usual): with the move on the board.' },
      moves: { type: 'array', items: { type: 'string' }, description: 'The moves from the start of a game, both sides, in SAN.' },
      fen: { type: 'string', description: 'A position in FEN.' },
      color: { type: 'string', enum: [...COLORS], description: 'With moves or fen: the side at the bottom, which is the one the player has.' },
      title: { type: 'string', description: 'A few words above it, for example "Here they had a fork". No move codes.' },
    },
    additionalProperties: false,
  },
};

const BOARDS = 2;
const LONGEST_LINE = 40;

type Shown = Extract<CoachAction, { type: 'position' }>;
/** `step`: the place in the game as the coach's tools count it. */
interface Place { shown: Omit<Shown, 'type' | 'title'>; own: string; step?: number; name?: string }

export interface Talk {
  /** The game that is talked about; empty until one was opened. */
  bits: () => GameBits;
  /** Opens again the game that was talked about when he last wrote. */
  load: () => Promise<void>;
  tools: Record<string, Handler>;
}

/** One answer of the coach in an open talk: what it looks at, and its tools. */
export function talkOf(s: CoachSessionRecord): Talk {
  let bits: GameBits = {};
  let boards = 0;

  async function open(id: unknown): Promise<void> {
    const want = id ?? s.about;
    if (typeof want !== 'string') throw new Refusal('Say which game: find_games gives the ids.', 'bad_tool_input');
    if (bits.game?.id !== want) {
      const found = await gameBits(want);
      if (!found.game) throw new Refusal(`There is no game with the id "${want}". find_games gives the ids.`, 'bad_tool_input');
      bits = found;
    }
    s.about = want;
  }

  const ofGame = (h: Handler): Handler => async (ctx, { game_id, ...input }) => {
    await open(game_id);
    return h({ ...ctx, ...bits }, input);
  };

  function sideIn(fen: string): Color | undefined {
    const k = posKey(fen);
    if (s.view?.color && posKey(s.view.fen) === k) return s.view.color;
    return s.sides?.[k] ?? (bits.parsed?.moves.some((m) => posKey(m.fenBefore) === k || posKey(m.fenAfter) === k) ? bits.game?.playerColor : undefined);
  }

  /** The position given, or the one shown last. Whose side he has is known for his own games; else the coach may say it. */
  const onBoard = (h: Handler): Handler => async (ctx, { he_plays, ...input }) => {
    if (input.fen === undefined && !s.view) throw new Refusal('No position is shown yet. Give one as fen, or show one first with show_position.', 'bad_tool_input');
    const fen = fenArg(ctx, input);
    const him = oneOf({ he_plays }, 'he_plays', COLORS) ?? sideIn(fen);
    const out = (await h({ ...ctx, him }, { ...input, fen })) as { fen_after?: string };
    if (him && out.fen_after) hisSide(s, out.fen_after, him);
    return out;
  };

  async function placeOf(ctx: Parameters<Handler>[0], input: Input): Promise<Place> {
    const inGame = input.game_id !== undefined || input.ply !== undefined;
    if ([inGame, input.moves !== undefined, input.fen !== undefined].filter(Boolean).length !== 1) {
      throw new Refusal('Give one of game_id with ply, moves, or fen.', 'bad_tool_input');
    }
    if (inGame) {
      await open(input.game_id);
      const { game, parsed } = bits;
      const ply = intArg(input, 'ply', 1, parsed?.moves.length ?? 0);
      const before = oneOf(input, 'when', ['before', 'after'] as const) === 'before';
      const move = parsed!.moves[ply - 1], came = before ? parsed!.moves[ply - 2] : move;
      return {
        shown: { fen: before ? move.fenBefore : move.fenAfter, color: game!.playerColor, gameId: game!.id, ply: before ? move.ply - 1 : move.ply, ...(came ? { lastMove: came.uci } : {}) },
        step: before ? ply - 1 : ply,
        own: `Your game against ${game!.opponentName}, ${before ? `before move ${move.moveNumber}` : `after move ${move.moveNumber}, ${sanToWords(move.san)}`}`,
      };
    }
    const color = oneOf(input, 'color', COLORS) ?? 'white';
    if (input.fen !== undefined) return { shown: { fen: fenArg(ctx, input), color }, own: 'A position to look at' };
    const moves = movesArg(input, 'moves', START_FEN, LONGEST_LINE)!;
    const last = moves.at(-1), book = serverBook();
    const name = book ? namesAlong(book, moves.map((m) => m.fenAfter)).at(-1) : undefined;
    return {
      shown: { fen: last?.fenAfter ?? START_FEN, color, ...(last ? { lastMove: last.uci } : {}) },
      own: name ?? (last ? 'After the first moves' : 'The start of a game'), ...(name ? { name } : {}),
    };
  }

  const showPosition: Handler = async (ctx, input) => {
    if (boards >= BOARDS) throw new Refusal('Two boards are enough for one answer. Say the rest in words.');
    const { shown, own, step, name } = await placeOf(ctx, input);
    const wanted = strArg(input, 'title', 60, false);
    setView(ctx, { fen: shown.fen, color: shown.color, ...(step === undefined ? {} : { ply: step }) });
    const read = wanted ? readerFor(s, bits)().read(wanted) : undefined;
    if (wanted && read && !read.ok) await report(s, ctx.emit, { kind: 'withheld_sentence', tool: SHOW_POSITION.name, attempted: wanted, reason: read.reason });
    const position: Shown = { type: 'position', ...shown, title: wanted && read?.ok ? notationToWords(wanted) : own };
    boards++;
    act(ctx, position);
    addLine(s, { role: 'coach', text: position.title, position });
    return {
      shown: true, position: describePosition(shown.fen), fen: shown.fen, whose_turn: SIDE(shown.fen), ...(name ? { name } : {}),
      ...(read && !read.ok ? { title_not_used: read.reason } : {}),
    };
  };

  return {
    bits: () => bits,
    load: async () => {
      if (s.about) await open(s.about).catch(() => { s.about = undefined; });   // the game was deleted meanwhile
    },
    tools: {
      get_game_overview: ofGame((ctx) => gameOverview(ctx)),
      get_move_details: ofGame(moveDetails),
      evaluate_position: onBoard(evaluatePosition),
      evaluate_move: onBoard(evaluateMove),
      list_threats: onBoard(listThreats),
      attackers: onBoard(attackersTool),
      read_move: onBoard(readMove),
      show_position: showPosition,
    },
  };
}
