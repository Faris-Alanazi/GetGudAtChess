// His own questions to the coach: what is asked, never the answer (replies.ts). A question that begins what he says, or is all of
// it, is sure; one buried in a long story is only a guess.
import type { PieceSymbol } from 'chess.js';
import { load } from '../../../core/board';
import { after } from '../../../why/why';
import { askBoard } from '../judge';
import { wordIn } from './glossary';
import { answerToIt, comesLater, isAnswer, lineIn, type Lead } from './line';
import { readMove, type MoveBoard } from './moves';
import { count, guess, sure, type About, type Ear, type Hearing, type Part } from './types';
import { asks, opensAsking, plain } from './words';

/** The words say by themselves that it is a question. */
const ABOUT: [About, RegExp][] = [
  ['clock', /\b(how (much|many) (time|minutes|seconds)|how long did (i|he|they)|how long (was|is) (i|he|my|his)|(whats|what (was|is)) (my|the|his) clock)\b/],
  ['often', /\b(how (often|many times)|(does|do|did) (this|that|it|these) happens? (to me )?(a lot|often|all the time|always)|do i (always|often|usually) (do|make|play|lose|miss|fall)|is (this|that|it) (my|a) (habit|usual|typical))\b/],
  ['theirs', /\b(what (was|is|were) (his|her|their|the|blacks?|whites?) (last |previous |latest )?move|what did (he|she|they|white|black|the opponent|my opponent) (just )?(play|move|do)( (before|last|there|here|just now))?$|(his|their) last move)\b/],
  ['mine', /\b(what (was|is) my (last )?move|what did i (just )?(play|move)|what have i played|which move did i play)\b/],
  ['then', /\b(what happened (next|then|after( that)?|in the game)|did (he|she|they) (really |actually )?(see|find|spot|play|take|notice|do) (it|that|this)|how did (it|the game) (go on|end|continue|finish)|what did (he|they) (play|do) (then|next|after( that)?))\b/],
  ['standing', /\b(whos? (was |is )?(better|winning|ahead|worse|up)|who (is|was) (better|winning|ahead|worse)|(am|was) i (still |already |even |really )?(winning|losing|better|worse|ok|okay|fine|lost|ahead|behind|down|up)|how (bad|good|much|far) (is|was|am|were) (it|this|that|i|my position)|is (it|this|that) (still )?(winning|won|losing|lost|equal|even|a draw|drawn)|how do i stand|(whats|what is|what was) the (score|eval|evaluation)|did i (lose|win) (something|anything|a piece|material)|how much (better|worse) (is|was) (it|that))\b/],
  ['left', /\b(how (many|much) (more|are left|moments|questions|left|longer)|how long (is|does|will) (this|it) (going to |gonna )?take|how long is this|is (this|that) the last( one)?|are we (done|finished)|when are we done)\b/],
  ['mouse', /\b((can|could|may|should|do) i (have to |need to |also |just )?(use|click|move|draw|type|say|write|show))\b.*\b(mouse|board|arrow|piece|pieces|type|say|click|answer|it|this|that)\b|\bhow do i (answer|show|draw)\b/],
  ['opening', /\b((whats|what is|which|what) (the name of |is )?(this|the|that) opening|(what|which) (kind of )?opening (is|was) (this|that|it)|what opening (did|do|are|have) (i|we|they|he)|name of (this|the) opening|(this|the|that) opening (called|name)|what is this (opening )?called|is this (a|the) (known |famous )?(opening|trap|gambit)|known trap)\b/],
  ['rival', /\b(how (strong|good) (was|is) (this guy|he|she|my opponent|the opponent|they|this player)|(whats|what is|what was) (his|her|their|my opponents?) (rating|elo|level)|who (did|was) i (play|playing)( against)?)\b/],
  ['result', /\b(did i (win|lose) (this|that|it|the game|here)|who won( this| that| it)?|how did (it|this|the game) end)\b/],
  ['colour', /\b((which|what) colou?r (am|was) i|(am|was) i (white|black)|do i (have|play) (white|black))\b/],
  ['turn', /\b(whose (turn|move) (is|was) it|(is|its|it is|isnt) (it |this )?(my|his|her|their|whites?|blacks?) (turn|move))\b/],
  ['really', /\b((dont|do not|cant) believe (you|that|it|this)|that cant be( right| true)?|are you (really |very )?sure|is that (really )?(true|right)|says who)\b/],
];
/** These need the look of a question around them. */
const WHY = /^(but |and |so |ok |okay |wait |hmm |no )*(why|how come|what for|explain why|i (still )?(dont|didnt) (get|understand) (why|what|how|this|that|it))\b/;

/** What he asks, when it can be told. `free`: nothing in his words reads as an answer. */
export function asking(text: string, t: string, parts: Part[], e: Ear, free: boolean): Hearing | null {
  const first = parts[0]?.t ?? t;
  const q = asks(text) || parts.some((p) => opensAsking(p.t));
  const word = wordIn(t) ?? wordIn(first);
  if (word) return sure({ kind: 'ask', about: 'word', word });
  if (e.stage === 'test' && /\bwhat (did you|has|have you|is|did) (chang|differen|new|mov)/.test(t)) return sure({ kind: 'ask', about: 'changed' });
  for (const [about, re] of ABOUT) {
    if (!re.test(t) || (about === 'turn' && !q)) continue;
    const ahead = re.test(first) || (parts.length > 1 && re.test(parts.at(-1)!.t));
    return free && (count(t) <= 16 || (ahead && count(t) <= 40)) ? sure({ kind: 'ask', about }) : guess({ kind: 'ask', about });
  }
  if (WHY.test(t)) return guess({ kind: 'ask', about: 'why' });
  if (!q) return null;
  if (opensAsking(first) && /\b(protect(s|ed|ing)?|defend(s|ed|ing)?|guard(s|ed|ing)?|attack(s|ed|ing)?|cover(s|ed|ing)?|hanging)\b/.test(first) && count(first) <= 10) {
    const square = squareNamed(first, e);
    if (square) return free ? sure({ kind: 'ask', about: 'guards', square }) : guess({ kind: 'ask', about: 'guards', square });
  }
  return null;
}

/** The square he asks about: named, or the one of the piece he names. Of two, the one that moved last. */
function squareNamed(t: string, e: Ear): string | null {
  const sq = /\b([a-h][1-8])\b/.exec(t);
  if (sq) return sq[1];
  const fen = e.sees?.fen ?? (e.m && (e.stage === 'find' ? askBoard(e.m) : e.m.fenAfter));
  const who = /\b(my|his|her|their|the) (pawn|knight|bishop|rook|queen|king)\b/.exec(t);
  const board = fen && load(fen);
  if (!who || !board) return null;
  const type = ({ pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' } as Record<string, PieceSymbol>)[who[2]];
  const mine = e.me === 'white' ? 'w' as const : 'b' as const;
  const at = board.findPiece({ type, color: who[1] === 'my' || who[1] === 'the' ? mine : mine === 'w' ? 'b' : 'w' });
  const last = e.sees?.last ?? e.m?.uci.slice(2, 4);
  return at.length === 1 ? at[0] : at.find((s) => s === last) ?? null;
}

const TRYING = /\b(what if|what about|how about|why not|why (didnt|dont|cant|couldnt|shouldnt) (i|we)|(can|could|cant|couldnt|should|shouldnt|may) (i|we)|instead|would (it|that|this|[a-h][1-8]|the|my)|is|was|and if|if (i|he|she|they|we|the|my|his|her|their|white|black|pawn|knight|bishop|rook|queen|king|[kqrnb]?[a-h]?x?[a-h][1-8])|and after|after ((he|she|they|i|white|black) (plays?|takes?|goes|go|moves?|push(es)?)|[kqrnb]?[a-h]?x?[a-h][1-8])|what happens (if|when|after)|or)\b/;
export const isTrying = (t: string): boolean => TRYING.test(t);
/** "I take a whole bishop, why is it only a pawn?": the move is there, but he wants to know something else. Not "why not Nd4?", "why can't I take back?" or "why is Nd4 bad?". */
const WHY_ELSE = /\b(why|how come)\b(?! (not|((i|we) )?(dont|didnt|cant|couldnt|shouldnt|wouldnt))\b)(?! (is|was|would|does|did|isnt|wasnt|doesnt) ([kqrnb]?[a-h]?x?[a-h][1-8]|((my|the) )?(pawn|knight|bishop|rook|queen|king|castling))\b)/;

/**
 * "What if I play Nd4 instead?", "can't I take back?", "what if I answer a4 with a6?": the move, the board it belongs to, and
 * the moves that come before it there. `short`: what he said is short enough to have nothing more in it.
 */
export function trying(text: string, e: Ear, short: boolean): Hearing | null {
  const m = e.m;
  if (!m) return null;
  const t = plain(text);
  const reply = m.refutation[0];
  const afterReply = reply ? after(m.fenAfter, reply) : null;
  const board = (fen: string | null | undefined, last?: string): MoveBoard[] => (fen ? [{ fen, me: e.me, ...(last ? { last } : {}) }] : []);
  const sees = board(e.sees?.fen, e.sees?.last), before = board(m.fenBefore, m.prev?.uci.slice(2, 4)), then = board(m.fenAfter, m.uci.slice(2, 4)), replied = board(afterReply, reply?.slice(2, 4));
  const once = (bs: MoveBoard[]): MoveBoard[] => bs.filter((b, k) => bs.findIndex((x) => x.fen === b.fen) === k);
  const asked = (uci: string, fen: string, lead: Lead | null, clear: boolean): Hearing => (clear && short && !WHY_ELSE.test(t) ? sure : guess)({ kind: 'ask', about: 'try', uci, fen, ...(lead?.moves.length ? { lead } : {}) });

  const line = lineIn(text, once([...sees, ...then, ...before, ...replied]), m);
  if (line) {
    const lead = { fen: line.fen, moves: line.moves.slice(0, -1) };
    return asked(line.moves.at(-1)!, lead.moves.reduce((f, u) => after(f, u) ?? f, lead.fen), lead, line.whole);
  }
  // he names an answer to a move that nobody can play here: on any other board it would be the answer to something else
  if (isAnswer(t)) return null;
  const answer = answerToIt(t);
  const back = !!answer || /\b(back|recapture|retake|after that|and then|then)\b/.test(t);
  for (const b of once([...(back ? replied : []), ...sees, ...before, ...then, ...replied])) {
    const r = readMove(answer ?? text, b);
    if (r.what !== 'move' || r.other || r.moves.length !== 1 || (!answer && comesLater(text, r.moves[0], b))) continue;
    // their answer is played first, and he does not see it yet
    return asked(r.moves[0], b.fen, reply && b.fen === afterReply && e.sees?.fen !== afterReply ? { fen: m.fenAfter, moves: [reply] } : null, true);
  }
  return null;
}
