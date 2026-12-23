// A line of moves beside the lesson, once the answer is out: the page plays it on a second board. It starts from one of the
// boards of this moment or from what he sees, and is checked like every line the coach shows (showLine in boardTools.ts).
import type Anthropic from '@anthropic-ai/sdk';
import { playMove } from './check';
import type { Scene } from './lessonFacts';
import type { Secret } from './playSecret';
import { refused, type ToolCtx, type ToolOutcome } from './toolKit';
import { runTool } from './tools';

const FROM = ['before', 'after', 'reply', 'now'] as const;

export const LESSON_LINE: Anthropic.Beta.BetaTool = {
  name: 'show_line',
  description: 'Play a few moves out on a second board beside the lesson. The player steps through them with Next and Back, and goes back to the lesson with a button. Only moves that stand in the facts of this moment or in a tool result.',
  input_schema: {
    type: 'object',
    properties: {
      from: { type: 'string', enum: [...FROM], description: 'The position the line starts from. before: before the player\'s move. after: after it. reply: after the opponent\'s best answer to it. now: the position on the board now.' },
      moves: { type: 'array', items: { type: 'string' }, description: 'Moves in SAN or UCI, at most 12.' },
      title: { type: 'string', description: 'A few words, for example "If you take back".' },
    },
    required: ['from', 'moves'],
    additionalProperties: false,
  },
};

const boardOf = ({ m, turn }: Scene, from: unknown): string | undefined => {
  if (from === 'before') return m.fenBefore;
  if (from === 'after') return m.fenAfter;
  if (from === 'now') return turn.fen;
  return from === 'reply' && m.refutation[0] ? playMove(m.fenAfter, m.refutation[0])?.fenAfter : undefined;
};

const KEPT = 'The player can still take the move back and look for the better one alone, so no other move of theirs is shown from there. Show what went wrong instead: from after, or reply.';
/** Does the line begin with a move of his that he is still to find? */
const givesAway = (x: Secret, fen: string, first: unknown): boolean => {
  const uci = fen === x.fen && typeof first === 'string' ? playMove(fen, first)?.uci : undefined;
  return !!uci && !x.known.has(uci);
};

/** `secret`: what is kept from him in a game that he can still put right. */
export async function lessonLine(ctx: ToolCtx, x: Scene, input: unknown, secret?: Secret | null): Promise<ToolOutcome> {
  const { from, moves, title } = (input ?? {}) as Record<string, unknown>;
  const fen = boardOf(x, from);
  if (!fen) {
    return refused(ctx, LESSON_LINE.name, input, from === 'reply' ? 'There is no answer of the opponent at this moment. Start from another position.' : `from must be one of ${FROM.join(', ')}.`);
  }
  if (secret && Array.isArray(moves) && givesAway(secret, fen, moves[0])) return refused(ctx, LESSON_LINE.name, input, KEPT);
  const { view } = ctx.s;
  ctx.s.view = { fen };
  const out = await runTool(ctx, LESSON_LINE.name, { moves, ...(title === undefined ? {} : { title }) });
  if (out.isError) ctx.s.view = view;
  return out;
}
