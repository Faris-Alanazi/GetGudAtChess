// Every mark of a move, decided from what the analysis stores, with no engine inside: the plain marks (core/win.ts
// labelFor), Brilliant and Great (core/special.ts), and Miss. The rules come from a study of real games.
// Order of decision: book (worked out by the page, core/openings.ts followBook) > brilliant > great > miss > plain.
// The words that explain a special mark or a Miss are here too (markReason), short enough to show under the board.
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { MissWhy, MoveLabel, MoveRecord, SpecialWhy } from '../contracts/types';
import { LABELS, MISTAKE_LOSS } from '../contracts/config';
import { SPECIAL, checkedVerdict, greatBlocked, judgeSpecial, savedFacts, type SpecialMark } from './special';
import { labelFor } from './win';

const params = (uci: string) => ({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci.slice(4, 5) || undefined });

/** The move played on the position, or null when it cannot be played there. */
function play(fen: string, uci: string): { game: Chess; to: string; captured?: PieceSymbol; enPassant: boolean } | null {
  try {
    const game = new Chess(fen);
    const m = game.move(params(uci));
    return { game, to: m.to, captured: m.captured, enPassant: m.flags.includes('e') };
  } catch {
    return null;
  }
}

/**
 * The sacrifice sniff of the deep pass (spec §3): the engine's best reply (`replyUci`, played on `fenAfter`) takes a
 * piece of the mover's that is not a pawn. Such a move gets the deep look, so a Brilliant cannot hide.
 */
export function replyTakesPiece(fenAfter: string, replyUci: string): boolean {
  const reply = play(fenAfter, replyUci);
  return !!reply?.captured && reply.captured !== 'p';
}

/** The numbers the Miss rule reads, from the mover's point of view (mates as in SpecialInput). */
export interface MissInput {
  loss: number;            // capped winning-chance points lost (the plain mark's number)
  winBefore: number;
  winAfter: number;
  prevLoss: number;        // what the opponent's previous move lost; 0 for the first move
  mateBefore?: number;     // a forced mate with the engine's best move
  mateAfter?: number;      // a forced mate after the move played; 0 = the move gave checkmate
}

/**
 * Miss: a chance let slip. It only ever replaces a Mistake or a Blunder (a loss of MORE than the Inaccuracy limit,
 * decisions §2). Either the mover had a forced mate and the move gives it up (even when it also loses the game,
 * decisions §3), or the opponent had just handed over a winning position (their move lost 10 or more), the mover
 * was winning (75 or more) and the move lets it slip without being lost after it (25 or more).
 * A won game turned into a lost one without a mate given up is a Blunder, not a Miss.
 */
export function missOf(i: MissInput): MissWhy | null {
  if (!(i.loss > LABELS.inaccuracy)) return null;
  const mateKept = i.mateAfter !== undefined && i.mateAfter >= 0;
  if (i.mateBefore !== undefined && i.mateBefore >= 1 && !mateKept) return { kind: 'mate', mateIn: i.mateBefore };
  if (i.prevLoss >= MISTAKE_LOSS && i.winBefore >= SPECIAL.missWinning && i.winAfter >= SPECIAL.missNotLost) return { kind: 'chance' };
  return null;
}

/** The marks of one move: the plain mark or Miss (`label`), and Brilliant or Great with its reason. */
export interface MoveMarks {
  label?: MoveLabel;       // absent: no mark, the loss could not be worked out
  special?: SpecialMark;
  specialWhy?: SpecialWhy;
  missWhy?: MissWhy;
}

/**
 * The marks of every move of a game, from what is saved on the moves. Pure: no engine.
 * - The plain mark comes from the saved numbers (loss, the engine's first choice), never from a deeper look, so the
 *   Best count does not drift with search depth (spec §3).
 * - Brilliant and Great are only given when both positions of the move had the deep look (their lines are saved):
 *   the quick numbers only choose which moves get it. A Brilliant also needs its saved deep check (10 million nodes or
 *   more, core/special.ts checkedVerdict); without one, or when it does not hold, the move gets Great or its plain mark.
 * - Great is never given to a move that repeats an earlier position, or to a check that follows a check of the same
 *   player's (decisions §4a: Great marks the idea, not its repetition).
 * - Miss reads the saved loss and chances, and the mate facts of the deep look where there was one. A saved 97.5
 *   with no mate recorded is "no known mate": no missed mate is invented.
 * - A move that gives checkmate is Best and never Brilliant or Great (decisions §4b); a last move that leaves a draw
 *   by rule is Best when 50 is at least the engine's first choice, else graded from its loss (decisions §8).
 * A move the rules cannot read keeps its plain mark.
 */
export function marksOf(moves: MoveRecord[]): MoveMarks[] {
  // Great marks the idea, not its repetition (decisions §4a)
  const noGreat = greatBlocked(moves);
  return moves.map((m, idx) => {
    const mates = m.san.endsWith('#');
    const isBest = mates ? true
      : m.drawnEnd ? m.winAfter >= m.winBefore
        : m.bestUci === undefined ? undefined : m.bestUci === m.uci;
    const plain = (): MoveMarks => ({ label: labelFor(m.loss, isBest, false) });
    let facts: ReturnType<typeof savedFacts>;
    try {
      facts = savedFacts(moves, idx);
    } catch {
      return plain();
    }
    // 1. Brilliant, then Great
    if (facts.deep && !mates) {
      let verdict: ReturnType<typeof judgeSpecial> = null;
      try {
        verdict = checkedVerdict(moves, idx, facts.input);
      } catch {
        verdict = null;
      }
      if (verdict && !(verdict.mark === 'great' && noGreat.has(idx))) {
        return { ...plain(), special: verdict.mark, specialWhy: verdict.why };
      }
    }
    // 2. Miss, on the saved numbers and the mate facts. A Miss only ever replaces a Mistake or a Blunder (decisions §2):
    //    the engine's first choice is Best, never a Miss, even when the search after it scores it lower (two separate
    //    searches: 2 such moves were once marked "Missed chance" in real games)
    const plainLabel = labelFor(m.loss, isBest, false);
    const miss = plainLabel === 'mistake' || plainLabel === 'blunder' ? missOf({
      loss: m.loss,
      winBefore: m.winBefore,
      winAfter: m.winAfter,
      prevLoss: idx > 0 ? moves[idx - 1].loss : 0,
      mateBefore: facts.input.mateBefore,
      mateAfter: facts.input.mateAfter,
    }) : null;
    if (miss) return { label: 'miss', missWhy: miss };
    // 3. the plain mark
    return plain();
  });
}

/** The marks put on the saved moves. A move keeps everything else it stores. */
export function withMarks(moves: MoveRecord[]): MoveRecord[] {
  const marks = marksOf(moves);
  return moves.map((m, i) => {
    const { special: _s, specialWhy: _w, missWhy: _m, label: _l, ...rest } = m;
    const k = marks[i];
    // no label at all when the loss could not be worked out: no mark
    return {
      ...rest,
      ...(k.label ? { label: k.label } : {}),
      ...(k.special ? { special: k.special, specialWhy: k.specialWhy } : {}),
      ...(k.missWhy ? { missWhy: k.missWhy } : {}),
    };
  });
}

// ---------- the words ----------

const PIECE_WORD: Record<string, string> = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen', p: 'pawn' };

/** "37.e5" or "37...Qxc1+". */
const moveName = (r: MoveRecord, san: string): string => `${r.moveNumber}${r.color === 'white' ? '.' : '...'}${san}`;

/** The pieces given up, in the order the sacrifice test found them, pawns only when nothing else was given: "knight and bishop". */
function piecesGiven(letters: string): string {
  const all = letters.split('').filter((l) => PIECE_WORD[l]);
  const pieces = all.filter((l) => l !== 'p');
  const words = (pieces.length ? pieces : all).map((l) => PIECE_WORD[l]);
  if (!words.length) return 'material';
  if (words.length === 1) return words[0];
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * A few plain words saying why a move has its special mark or is a Miss, for the player to read under the board.
 * `special` is the Brilliant or Great mark shown (from specialsOf, which knows whether the marks are current);
 * without one, a move whose label is 'miss' gets the Miss words. Undefined for every other move.
 */
export function markReason(rec: MoveRecord, special?: SpecialMark | null): string | undefined {
  const you = rec.isPlayer;
  if (special === 'brilliant') {
    const what = piecesGiven(rec.specialWhy?.gave ?? '');
    return you ? `You gave up your ${what}, and it works.` : `Your opponent gave up their ${what}, and it works.`;
  }
  if (special === 'great') {
    const why = rec.specialWhy;
    if (why?.turned) return 'This move turned the game around.';
    const loses = why?.altValue !== undefined && why.altValue < SPECIAL.missNotLost;
    return `The only move that keeps the game. ${loses ? 'Everything else loses.' : 'Everything else is worse.'}`;
  }
  const drawn = rec.drawnEnd;
  if (rec.label !== 'miss') {
    if (!drawn) return undefined;
    // a draw by rule on the board (decisions §8)
    const line = drawn === 'repetition' ? 'This repeats the position a third time: the game is a draw.' : 'This makes the game a draw.';
    const wasWinning = rec.winBefore >= SPECIAL.missWinning;
    return wasWinning ? `${line} ${you ? 'You' : 'Your opponent'} let a winning position go.` : line;
  }
  const best = rec.bestSan ? moveName(rec, rec.bestSan) : undefined;
  if (rec.missWhy?.kind === 'mate') {
    const n = rec.missWhy.mateIn;
    const had = `${you ? 'You' : 'Your opponent'} had ${n ? `mate in ${n}` : 'a forced mate'}${best ? ` (${best})` : ''}.`;
    // a missed mate that ends the game drawn (a stalemate, a repetition) says so, not that the mover is losing
    if (drawn) return `${had} This lets it go, and the game is a draw.`;
    const losing = rec.winAfter < SPECIAL.missNotLost;
    return `${had} This lets it go${losing ? `, and now ${you ? 'you are' : 'they are'} losing` : ''}.`;
  }
  const handed = you ? 'Your opponent gave you a winning chance' : 'You gave your opponent a winning chance';
  return `${handed}${best ? ` (${best} was best)` : ''}. This lets it slip${drawn ? ', and the game is a draw' : ''}.`;
}
