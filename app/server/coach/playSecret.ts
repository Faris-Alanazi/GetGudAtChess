// He sits in a game and looks for his move: it is his to find. Until he may hear it, the coach names no move of his that nobody
// has named (the best one would be given away, and any other could send him into a bad one), says nothing about the square a good
// move goes to, draws neither, and its tools leave both out. What he has named himself, or the page, may be talked about.
import type { Color } from '../../src/contracts/types';
import type { SentenceDraw } from '../../src/coach/protocol';
import { clausesOf, plain } from '../../src/coach/brain/hear/words';
import { readMove } from '../../src/coach/brain/hear/moves';
import { load } from '../../src/core/board';
import { draw } from './boardTools';
import { isSquare, playMove } from './check';
import { thingsHeard, thingsIn } from './lessonGuard';
import { evaluateMove, evaluatePosition, listThreats } from './positionTools';
import type { Reader } from './reader';
import { movesSaid, type LastMove } from './saysMove';
import { Refusal, SIDE, fenArg, type Handler } from './toolKit';

export interface Secret {
  /** The board with him to move, also while the bot still thinks about its move. */
  fen: string;
  him: Color;
  /** The moves that are as good as the best one (UCI), as far as the engine has looked. */
  good: readonly string[];
  last?: LastMove;
  /** Moves (UCI) and squares that were named in this position already. */
  known: ReadonlySet<string>;
  /** From now on these are no secret either. */
  reveal?: (names: readonly string[]) => void;
}

const to = (uci: string): string => uci.slice(2, 4);
const NAMES_A_MOVE = 'It is a move the player could play now, and nobody has named it yet: they are still looking for theirs. Say what to look at, not what to play.';
const TOO_MUCH = 'It says too much about one square: the player is still looking for their move. Say what to look at in general.';
/** Said of a piece of theirs that has just moved, these words are the answer. */
const TELLING = new Set(['guard', 'hang', 'take', 'win', 'lose', 'danger', 'safe', 'trade', 'trap']);

const castles = (fen: string, uci: string): boolean => load(fen)?.get(uci.slice(0, 2) as never)?.type === 'k' && Math.abs(uci.charCodeAt(0) - uci.charCodeAt(2)) > 1;

/** A square a good move goes to, that nobody has named. Their last move may be talked about, as long as nothing is said about taking it. */
const tellsSquare = (x: Secret, squares: readonly string[], telling: boolean): boolean =>
  x.good.map(to).some((s) => squares.includes(s) && !x.known.has(s) && (telling || s !== x.last?.to));

/** Why a sentence may not be said now, or null when it may. */
export function givesAway(sentence: string, x: Secret): string | null {
  // "castle soon" is good advice, as long as it is not the move to find
  const move = movesSaid(sentence, x.fen, x.last).find((m) => !x.known.has(m) && (x.good.includes(m) || !castles(x.fen, m)));
  if (move) return NAMES_A_MOVE;
  const things = thingsIn(sentence);
  return tellsSquare(x, things, things.some((t) => TELLING.has(t))) ? TOO_MUCH : null;
}

/** So many moves can be meant at once; more is no move that he has named. */
const FEW = 4;
/** "Is d4 protected?" asks how a square stands: the reader of moves would find the ones that go there. */
const HOW_IT_STANDS = /\b(is|are|isnt|arent|was|still|not)\b.*\b(un)?(protected|guarded|defended|covered|attacked|safe|free|hanging|hung|loose|weak|empty)\b/;
const PLAYS = /\b(play|take|takes|go|goes|move|push|put|castle|to)\b/;
/** What was named in this position: the moves and squares in his own words, and the moves of his that the page has said. */
export function namedHere(x: Pick<Secret, 'fen' | 'him' | 'last'>, his: readonly string[], page: readonly string[]): string[] {
  const moves = page.flatMap((t) => movesSaid(t, x.fen, x.last));
  for (const text of his) {
    for (const part of [text, ...clausesOf(text).map((c) => c.words.join(' '))]) {
      if (HOW_IT_STANDS.test(plain(part)) && !PLAYS.test(plain(part))) continue;
      const r = readMove(part, { fen: x.fen, me: x.him, ...(x.last ? { last: x.last.to } : {}) });
      if (r.what === 'move' && !r.other && r.moves.length <= FEW) moves.push(...r.moves);
    }
  }
  const squares = his.flatMap(thingsHeard).filter(isSquare);
  return [...new Set([...moves.flatMap((m) => [m, m.slice(0, 2), to(m)]), ...squares])];
}

/** A green or a red arrow would say whether the move he has named is good. */
function noVerdict(d: SentenceDraw | undefined, x: Secret): SentenceDraw | undefined {
  const c = load(x.fen);
  const his = (sq: string) => c?.get(sq as never)?.color === x.him[0];
  return d && { ...d, arrows: d.arrows.map((a) => (his(a.from) ? { ...a, color: 'blue' } : a)) };
}

/** No sentence that gives it away. */
export const withholds = (r: Reader, x: Secret): Reader => ({
  ...r,
  read: (sentence) => {
    const reason = givesAway(sentence, x);
    return reason ? { ok: false, mention: 'the move to find', reason } : r.read(sentence);
  },
});
/** And no colour that says it. */
export const keepsSecret = (r: Reader, x: Secret): Reader => ({ ...withholds(r, x), draw: (sentence) => noVerdict(r.draw(sentence), x) });

// ---------- the tools ----------

const LEFT_OUT = 'left out: the player is still looking for their move';
type Out = Record<string, unknown>;

/**
 * "Why not d4?": what comes of a move he has named himself is his to hear, "their pawn on d5 takes on e4" as well when a good move
 * goes to d5. So the two squares of their answer may be spoken of. The good move itself stays unsaid (NAMES_A_MOVE).
 */
function answerToHis(x: Secret, out: Out): string[] {
  const his = playMove(x.fen, (out.move as { san: string }).san)?.uci;
  const reply = (out.punishing_line as { san: string }[] | undefined)?.[0]?.san;
  const uci = his && x.known.has(his) && reply ? playMove(String(out.fen_after), reply)?.uci : undefined;
  return uci ? [uci.slice(0, 2), to(uci)] : [];
}

/** The tools that would tell the move, on the board he sees. Any other position is looked at as in every talk. */
export function secretTools(x: Secret): Record<string, Handler> {
  const pieces = (fen: string) => fen.split(' ')[0];
  const here = (h: Handler, hide: (out: Out, hisTurn: boolean) => Out): Handler => async (ctx, input) => {
    const fen = fenArg(ctx, input);
    const out = (await h(ctx, { ...input, fen })) as Out;
    return pieces(fen) === pieces(x.fen) ? hide(out, SIDE(fen) === x.him) : out;
  };
  const tells = (text: string) => movesSaid(text, x.fen, x.last).some((m) => x.good.includes(m));
  return {
    evaluate_position: here(evaluatePosition, (out, hisTurn) => (hisTurn ? { ...out, best_moves: LEFT_OUT } : out)),
    evaluate_move: here(evaluateMove, ({ engine_best_move, best_line, what_goes_wrong, ...out }, hisTurn) => {
      const why = what_goes_wrong as { said_as: string; steps: string[] } | undefined;
      if (!hisTurn) return { ...out, engine_best_move, best_line, what_goes_wrong };
      x.reveal?.(answerToHis(x, out));
      return { ...out, engine_best_move: LEFT_OUT, ...(why ? { what_goes_wrong: { ...why, steps: why.steps.filter((s) => !tells(s)) } } : {}) };
    }),
    list_threats: here(listThreats, (out) => {
      const { [`${x.him}_can_play_now`]: _now, [`${x.him}_threatens_next`]: _next, in_danger, ...rest } = out;
      return { ...rest, in_danger: (in_danger as { side: string }[]).filter((d) => d.side === x.him), left_out: 'What the player can take or threaten: they are still looking for their move.' };
    }),
    draw: async (ctx, input) => {
      const arrows = Array.isArray(input.arrows) ? (input.arrows as Out[]) : [];
      const squares = Array.isArray(input.squares) ? (input.squares as Out[]).map((q) => String(q?.square)) : [];
      const moves = (load(x.fen)?.moves({ verbose: true }) ?? []).map((m) => m.from + m.to);
      if (arrows.some((a) => moves.includes(`${a?.from}${a?.to}`) && ![...x.known].some((k) => k.startsWith(`${a.from}${a.to}`)))) throw new Refusal(NAMES_A_MOVE);
      if (tellsSquare(x, squares, true)) throw new Refusal(TOO_MUCH);
      return draw(ctx, input);
    },
  };
}
