// Why a move was a mistake, worked out from the board and the engine's lines. No AI and no guessing:
// every sentence says something this code has checked on the board. The move card shows it step by
// step ("Show me why"), and the coach gets the same steps as its facts.
//
// The engine only gives numbers and lines. The logic is found here by comparing the position before the
// move with the position after it: what the move stopped protecting, what line it opened, what was
// already attacked, and what the opponent's best reply does with that.
import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import { load, nullMoveFen, seeGain, valueOf } from './board';
import { lineLength, playLine, survivingPromotion, swap, winOf, type Settled, type Win } from './line';
import { moveWords, pieceList, quietWords } from './quietWords';

export type WhyKind = 'allows_mate' | 'loses_material' | 'missed_mate' | 'missed_win' | 'quiet';
export type Mechanism =
  | 'moved_into_capture'   // the piece the player moved can be taken where it now stands
  | 'left_unprotected'     // the piece the player moved was protecting the piece that is lost
  | 'blocked_protector'    // the piece the player moved now stands in the way of the player's own protector
  | 'opened_line'          // the piece the player moved was standing between an attacker and the piece that is lost
  | 'ignored_threat'       // the piece was already attacked before the move, and the move did not deal with it
  | 'fork'                 // the reply attacks two pieces at once
  | 'check_then_take'      // the reply is a check; the piece is taken after it
  | 'removed_protector'    // the reply takes the only protector, then the piece
  | 'pawn_gets_through'    // the opponent's pawn becomes a queen
  | 'trapped'              // the reply attacks a piece that has no safe square to go to
  | 'other';

/** How a missed win works: what the best move does (worked out by howItWins below). */
export type WinHow =
  | 'free_piece'        // it takes a piece or pawn that nothing protects
  | 'worth_more'        // it takes a protected piece with a piece that is worth less
  | 'trade'             // it takes, and the trade that follows comes out ahead
  | 'fork'              // it attacks two pieces at once, and takes one of them
  | 'check_then_take'   // it gives check, and a piece is taken once the check is answered
  | 'attack'            // it attacks a piece that is then won
  | 'later';            // the material is won later in the line; the code cannot say more than the line itself

export type WhyColor = 'green' | 'red' | 'blue' | 'yellow';

export interface WhyStep {
  /** Shown on the position before the move, or on the position after it. */
  where: 'before' | 'after';
  text: string;
  arrows: { from: string; to: string; color: WhyColor }[];
  squares: { square: string; color: WhyColor }[];
}

export interface MoveWhy {
  kind: WhyKind;
  mechanism?: Mechanism;
  /** Only for a missed win: how the best move wins the material. */
  how?: WinHow;
  /** Only when nothing was missed: the move and the best move take the same piece, with different pieces. */
  sameCapture?: true;
  /** One sentence for the move card. */
  summary: string;
  /** The same thing step by step: short sentences, each with its position and its drawing. */
  steps: WhyStep[];
}

export interface WhyInput {
  fenBefore: string;
  uci: string;
  /** The engine's best line after the move, starting with the opponent's reply (uci). */
  refutation?: string[];
  /** The engine's best line before the move, starting with its best move (uci). */
  bestLine?: string[];
  /** True when the move is the player's ("you"), false when it is the opponent's ("they"). */
  mine: boolean;
}

type Side = 'w' | 'b';
const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** Half-moves of a line that are looked at (the move itself counts as the first). */
const WINDOW = 9;
/** So many pawns more could have been won than the move loses: then the missed win is the reason, and the loss comes second. */
const CLEARLY_MORE = 2;
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The words for the two sides. Sentences are written for "you moved"; for the opponent's move they are swapped. */
interface Voice { You: string; you: string; Your: string; your: string; They: string; they: string; Their: string; their: string; them: string }
const MINE: Voice = { You: 'You', you: 'you', Your: 'Your', your: 'your', They: 'They', they: 'they', Their: 'Their', their: 'their', them: 'them' };
const THEIRS: Voice = { You: 'They', you: 'they', Your: 'Their', your: 'their', They: 'You', they: 'you', Their: 'Your', their: 'your', them: 'you' };

/** Material of `side` minus the other side's, in pawns (kings are not counted). */
function balance(fen: string, side: Side): number {
  const c = load(fen);
  if (!c) return 0;
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k') s += (p.color === side ? 1 : -1) * valueOf(p.type);
  return s;
}

/** The square the captured piece stood on (a pawn taken in passing stands beside the square the capture lands on). */
const takenOn = (m: Move): string => (m.flags.includes('e') ? m.to[0] + m.from[1] : m.to);

/**
 * Where the first mover really loses material in a line: the first capture against the mover in a trade that the mover comes
 * out of behind. A trade is the captures on one square, one side after the other: each side takes back at once,
 * or after checks of its own only. Once the play goes quiet the trade is over: a later capture against the mover on
 * that square starts a new one, but what the mover wins back there still counts for the old one (a pawn the mover
 * gets back on its square was not lost). A level trade is not a loss: pawn takes pawn and a pawn takes back, or
 * a knight for a bishop. -1 when no single trade loses material.
 */
function losingCapture(moves: Move[]): number {
  const first = moves[0].color;
  interface Trade { net: number; against: number; at: number }
  const open = new Map<string, Trade>();
  const all: Trade[] = [];
  moves.forEach((m, k) => {
    open.delete(m.from); // the piece that took there has left: that trade is over
    if (!m.captured) return;
    let t = open.get(m.to);
    if (t && m.color !== first && !moves.slice(t.at + 1, k).every((x) => x.color !== m.color || x.san.includes('+'))) t = undefined;
    if (!t) {
      t = { net: 0, against: -1, at: k };
      all.push(t);
      open.set(m.to, t);
    }
    t.at = k;
    if (m.color === first) t.net += valueOf(m.captured);
    else {
      t.net -= valueOf(m.captured);
      if (t.against < 0) t.against = k;
    }
  });
  let at = -1;
  for (const t of all) if (t.net <= -1 && t.against >= 1 && (at < 0 || t.against < at)) at = t.against;
  return at;
}

interface Outcome {
  /** The line as far as it was played, and the part of it that counts. */
  line: Move[];
  moves: Move[];
  /** The first mover's material at the end minus at the start, in pawns. */
  change: number;
  /** After equal pieces cancel out: what the first mover took, and what was taken from the first mover. */
  took: PieceSymbol[];
  gave: PieceSymbol[];
  /** A checkmate inside the line: by the first mover or by the other side, and on which of that side's moves. */
  mateBy?: 'first' | 'second';
  mateIn?: number;
}

/** What a line leads to for the side that moves first in it. */
function outcome(fen: string, ucis: string[]): Outcome {
  const line = playLine(fen, ucis, lineLength(WINDOW));
  let end = Math.min(line.length, WINDOW);
  // a capture at the end of the window still gets its answer
  while (end < Math.min(line.length, WINDOW + 4) && line[end - 1].captured) end++;
  let moves = line.slice(0, end);
  const out: Outcome = { line, moves, change: 0, took: [], gave: [] };
  const mateAt = moves.findIndex((m) => m.san.endsWith('#'));
  if (mateAt >= 0) {
    out.mateBy = mateAt % 2 === 0 ? 'first' : 'second';
    out.mateIn = Math.floor(mateAt / 2) + 1;
    moves = moves.slice(0, mateAt + 1);
    out.moves = moves;
  }
  if (!moves.length) return out;
  const first = moves[0].color;
  out.change = balance(moves[moves.length - 1].after, first) - balance(fen, first);
  for (const m of moves) if (m.captured) (m.color === first ? out.took : out.gave).push(m.captured);
  for (const p of out.took.slice()) {
    if (out.gave.includes(p)) {
      out.gave.splice(out.gave.indexOf(p), 1);
      out.took.splice(out.took.indexOf(p), 1);
    }
  }
  return out;
}

/** The squares strictly between two squares on one line (row, column or diagonal); empty when they are not on one line. */
function between(a: string, b: string): string[] {
  const [af, ar] = [a.charCodeAt(0) - 97, Number(a[1]) - 1];
  const [bf, br] = [b.charCodeAt(0) - 97, Number(b[1]) - 1];
  const df = Math.sign(bf - af);
  const dr = Math.sign(br - ar);
  if (!(af === bf || ar === br || Math.abs(af - bf) === Math.abs(ar - br))) return [];
  const out: string[] = [];
  let f = af + df;
  let r = ar + dr;
  while (f !== bf || r !== br) {
    out.push(String.fromCharCode(97 + f) + String(r + 1));
    f += df;
    r += dr;
  }
  return out;
}

/** A move in plain words: "bishop takes knight on f3", "knight to c7", "castling short", "pawn to e8 (a new queen)". */
function say(m: Move, names = true): string {
  if (m.flags.includes('k')) return 'castling short';
  if (m.flags.includes('q')) return 'castling long';
  const base = m.captured ? `${NAME[m.piece]} takes ${NAME[m.captured]} on ${m.to}` : `${NAME[m.piece]} to ${m.to}`;
  return m.promotion && names ? `${base} (a new ${NAME[m.promotion]})` : base;
}

/** "your knight", "a rook and a pawn", "two pawns", "your queen for a rook". */
function materialWords({ net, pieces }: Pick<Settled, 'net' | 'pieces'>, whose: string): string {
  const { won, given } = swap(pieces);
  const worth = (list: PieceSymbol[]) => list.reduce((n, p) => n + valueOf(p), 0);
  // too many pieces to name, or a pawn became a piece on the way: then the list is not what was won
  if (!won.length || won.length + given.length > 3 || Math.abs(worth(won) - worth(given) - net) > 0.01) return net >= 5 ? 'a lot of material' : 'material';
  return given.length ? `${pieceList(won, whose)} for ${pieceList(given)}` : pieceList(won, whose);
}

/** The verbs of a win: "they win a knight", "they get a new queen". */
interface Verbs { win: string; get: string }
const winWords = (w: Win, whose: string, verb: Verbs): string => (w.kind === 'promote'
  ? `${verb.get} a new ${NAME[survivingPromotion(w.moves, w.winner)?.promotion ?? 'q']}`
  : `${verb.win} ${materialWords(w, whose)}`);

/** What falls further on in the same line: " After that they win a rook too." Empty when that is not worth a word. */
function laterWords(w: Win | null, who: string, verb: Verbs): string {
  if (!w?.later) return '';
  if (w.later.kind === 'promote') return ` After that ${who} ${verb.get} a new queen too.`;
  const words = materialWords(w.later, 'a');
  return ` After that ${who} ${verb.win} ${words === 'material' ? 'more material' : words === 'a lot of material' ? 'a lot more' : `${words} too`}.`;
}

/** After this capture is played, can the other side legally take back on the same square? */
function canTakeBack(fen: string, capUci: string): boolean {
  const c = load(fen);
  if (!c) return false;
  try {
    c.move({ from: capUci.slice(0, 2), to: capUci.slice(2, 4), promotion: capUci.slice(4, 5) || undefined });
  } catch {
    return false;
  }
  return c.moves({ verbose: true }).some((m) => m.to === capUci.slice(2, 4) && !!m.captured);
}

/**
 * Something looks at the square of this capture, and still nothing can take back: which guard it is, and what holds it.
 * Null when they can take back. `w` as in howItWins: "you" is the side that captures.
 */
function heldGuard(fen: string, cap: Move, w: { you: string; their: string }): string | null {
  if (canTakeBack(fen, cap.from + cap.to + (cap.promotion ?? ''))) return null;
  const c = load(cap.after);
  const loser = other(cap.color);
  const guards = c?.attackers(cap.to as Square, loser) ?? [];
  const guard = guards.length === 1 ? c!.get(guards[0]) : undefined;
  if (c && guard) {
    const mine = w.you === 'you' ? 'your' : 'their';
    const named = (sq: Square) => `${mine} ${NAME[c.get(sq)!.type]} on ${sq}`;
    if (guard.type === 'k') {
      const cover = c.attackers(cap.to as Square, cap.color)[0];
      if (cover) return `Only ${w.their} king protects it, and it cannot take back: ${named(cover)} guards that square.`;
    } else {
      // with the guard where it would take back, who looks at the king that does not look at it now?
      const king = c.findPiece({ type: 'k', color: loser })[0];
      const now = king ? c.attackers(king, cap.color) : [];
      const then = load(cap.after)!;
      then.remove(guards[0]);
      then.remove(cap.to as Square);
      then.put(guard, cap.to as Square);
      const by = king && then.attackers(king, cap.color).find((sq) => !now.includes(sq));
      if (by) return `${up(w.their)} ${NAME[guard.type]} on ${guards[0]} protects it, but it cannot take back: ${named(by)} pins it to the king.`;
    }
  }
  return 'It looks protected, but nothing can take back.';
}

/** Has the piece on this square (of the side to move) a move after which it cannot be taken at a gain? */
function hasSafeMove(fen: string, square: string): boolean {
  const c = load(fen);
  if (!c) return true;
  for (const m of c.moves({ verbose: true })) {
    if (m.from !== square) continue;
    const next = load(m.after);
    if (!next) continue;
    const lost = next.moves({ verbose: true }).some((r) => r.to === m.to && !!r.captured && seeGain(m.after, r.from + r.to + (r.promotion ?? '')) >= 1);
    if (!lost) return true;
  }
  return false;
}

const arrow = (from: string, to: string, color: WhyColor) => ({ from, to, color });
const mark = (square: string, color: WhyColor) => ({ square, color });

/**
 * The engine's line in words, up to the last take in these moves: "knight to d4, then bishop to b3, then knight takes pawn
 * on c2". A long line is told by its first three moves, then the take the sentence is about (the best of `won`, by the side
 * that wins it) and what follows on that square.
 */
function lineInWords(moves: Move[], winner: Side, won: readonly PieceSymbol[]): string {
  let last = moves.length - 1;
  while (last > 0 && !moves[last].captured && !moves[last].promotion) last--;
  const tell = (from: number, to: number) => moves.slice(from, to + 1).map((m) => say(m)).join(', then ');
  if (last <= 4) return tell(0, last);
  // how much a move says about the win: a new piece, then the pieces that are named, then any other take
  const says = (m: Move): number => (m.color !== winner ? 0 : m.promotion ? 30 : !m.captured ? 0 : valueOf(m.captured) + (won.includes(m.captured) ? 10 : 0));
  let key = last;
  for (let k = last - 1; k >= 3; k--) if (says(moves[k]) > says(moves[key])) key = k;
  let end = key;
  while (end < last && moves[end + 1].captured && moves[end + 1].to === moves[key].to) end++;
  return `${tell(0, 2)}, ${key === 3 ? 'then' : 'and a few moves later'} ${tell(key, end)}`;
}

/**
 * How the side that plays `moves[0]` wins material in that line (the capture that wins it is `moves[capAt]`):
 * what its first move does. `w` speaks for the winner ("you") and names the loser's pieces ("their").
 * The text is empty when the code cannot say more than the line itself.
 */
function howItWins(
  fen: string, moves: Move[], capAt: number, w: { you: string; their: string; they: string },
): { text: string; squares: string[]; how: WinHow } {
  const first = moves[0];
  const cap = moves[capAt];
  const winner = first.color;
  const loser = other(winner);
  const before = load(fen);
  const after = load(first.after);
  if (!before || !after || !cap.captured) return { text: '', squares: [], how: 'later' };
  const victim = NAME[cap.captured];
  if (capAt === 0) {
    if (before.attackers(cap.to as Square, loser).length === 0) return { text: 'Nothing protects it.', squares: [cap.to], how: 'free_piece' };
    const held = heldGuard(fen, cap, w);
    if (valueOf(cap.piece) < valueOf(cap.captured)) {
      return { text: held ?? `A ${NAME[cap.piece]} is worth less than a ${victim}, so it does not matter that the ${victim} is protected.`, squares: [cap.to], how: 'worth_more' };
    }
    return { text: held ?? '', squares: [cap.to], how: 'trade' };
  }
  // one piece attacks two targets at once, and takes one of them
  const piece = first.promotion ?? first.piece;
  const targets: { square: string; type: PieceSymbol }[] = [];
  for (const row of after.board()) for (const p of row) {
    if (!p || p.color !== loser) continue;
    if (!after.attackers(p.square, winner).includes(first.to)) continue;
    const guarded = after.attackers(p.square, loser).length > 0;
    if (p.type === 'k' || valueOf(p.type) > valueOf(piece) || !guarded) targets.push({ square: p.square, type: p.type });
  }
  if (targets.length >= 2 && cap.from === first.to && targets.some((t) => t.square === cap.to)) {
    targets.sort((a, b) => valueOf(b.type) - valueOf(a.type));
    const t1 = targets[0];
    const t2 = targets.find((t) => t.square === cap.to && t !== t1) ?? targets[1];
    return {
      text: `From ${first.to} the ${NAME[first.piece]} attacks ${w.their} ${NAME[t1.type]} on ${t1.square} and ${w.their} ${NAME[t2.type]} on ${t2.square} at the same time, and ${w.they} can only save one.`,
      squares: [t1.square, t2.square],
      how: 'fork',
    };
  }
  const there = after.get(cap.to as Square);
  const stands = !!there && there.color === loser && there.type === cap.captured;
  if (first.san.includes('+')) {
    return { text: `It gives check, and once ${w.they} answer it ${w.you} take ${w.their} ${victim}.`, squares: stands ? [cap.to] : [], how: 'check_then_take' };
  }
  if (stands && !first.captured) {
    const by = newAttacker(before, after, cap.to as Square, first);
    if (by) {
      const stuck = cap.captured !== 'p' && !hasSafeMove(first.after, cap.to);
      const attacks = by === first.to ? 'It attacks' : `It opens the way for ${w.you === 'you' ? 'your' : 'their'} ${NAME[after.get(by)!.type]} on ${by}, which attacks`;
      return { text: `${attacks} ${w.their} ${victim} on ${cap.to}${stuck ? ', which has no safe square to go to' : ''}.`, squares: [cap.to], how: 'attack' };
    }
  }
  // a capture that starts a longer trade is still a trade; anything else is only known as the engine's line
  return { text: '', squares: stands ? [cap.to] : [], how: first.captured ? 'trade' : 'later' };
}

/** The piece that attacks a square since this move: the one that moved, when it is one of them, else one whose way it opened. */
function newAttacker(before: Chess, after: Chess, sq: Square, m: Move): Square | undefined {
  const was = before.attackers(sq, m.color);
  const now = after.attackers(sq, m.color).filter((x) => !was.includes(x));
  return now.find((x) => x === m.to) ?? now[0];
}

/**
 * Did the move the player played take the very piece that the best line wins (its capture `capAt`)? Then nothing was
 * missed: it was taken another way. The piece is followed back to the square it stands on now.
 */
function tookItAnyway(his: Move, bestMoves: Move[], capAt: number): boolean {
  if (!his.captured || capAt < 0) return false;
  let sq = takenOn(bestMoves[capAt]);
  for (let j = capAt - 1; j >= 1; j--) if (bestMoves[j].color !== his.color && bestMoves[j].to === sq) sq = bestMoves[j].from;
  return takenOn(his) === sq;
}

/**
 * What the other side answers in the engine's line, and what that answer does on the board: the one concrete thing there is
 * to show when nothing is won or lost at once. `next`: what follows it in the line.
 */
function answerStep(v: Voice, reply: Move, next?: Move): WhyStep {
  const does = moveWords(reply, v.their, v.your, next);
  return {
    where: 'after',
    text: `After ${v.your} move, ${v.their} best answer is ${say(reply)}${does ? `: ${does.text}` : ''}.`,
    arrows: [arrow(reply.from, reply.to, 'red')],
    squares: does?.on ? [mark(does.on, 'red')] : [],
  };
}

/** "Better was ..." on the position before the move. */
function betterStep(best: Move | undefined, clause: string): WhyStep[] {
  if (!best) return [];
  return [{ where: 'before', text: `Better was ${say(best)}${clause}.`, arrows: [arrow(best.from, best.to, 'green')], squares: [] }];
}

/**
 * The logic of one move that lost winning chances. Null when there is nothing to work with (no engine line).
 */
export function explainMove(i: WhyInput): MoveWhy | null {
  try {
    return explain(i);
  } catch {
    return null;
  }
}

function explain(i: WhyInput): MoveWhy | null {
  const v = i.mine ? MINE : THEIRS;
  const played = outcome(i.fenBefore, [i.uci, ...(i.refutation ?? [])]);
  const his = played.moves[0];
  if (!his) return null;
  const bestMoves = i.bestLine?.length ? outcome(i.fenBefore, i.bestLine) : null;
  const best = bestMoves?.moves[0] && bestMoves.moves[0].lan !== his.lan ? bestMoves.moves[0] : undefined;
  const reply = played.moves[1];
  if (!reply && !best) return null;
  const mover = his.color;
  const opp = other(mover);

  // ----- it lets the opponent give checkmate -----
  if (played.mateBy === 'second' && reply) {
    const n = played.mateIn ?? 1;
    const text = n === 1
      ? `This lets ${v.them} give checkmate at once: ${say(reply)}.`
      : `This lets ${v.them} force checkmate in ${n} moves. It starts with ${say(reply)}.`;
    return {
      kind: 'allows_mate',
      summary: text,
      steps: [
        { where: 'after', text, arrows: [arrow(reply.from, reply.to, 'red')], squares: [] },
        ...betterStep(best, ''),
      ],
    };
  }

  // ----- the player had checkmate -----
  if (bestMoves?.mateBy === 'first' && best) {
    const n = bestMoves.mateIn ?? 1;
    const text = n === 1
      ? `${v.You} had checkmate here: ${say(best)}.`
      : `${v.You} had a forced checkmate in ${n} moves here, starting with ${say(best)}.`;
    return {
      kind: 'missed_mate',
      summary: text,
      steps: [
        { where: 'before', text, arrows: [arrow(best.from, best.to, 'green')], squares: [] },
        { where: 'after', text: `${v.You} played ${say(his)} instead, and the checkmate was gone.`, arrows: [], squares: [] },
      ],
    };
  }

  // what the best line wins is only claimed when the line is known beyond its first move
  const bestKnown = !!bestMoves && (i.bestLine?.length ?? 0) >= 2;
  const bestChange = bestMoves && bestKnown ? bestMoves.change : 0;
  const bestWin = best && bestMoves && bestChange >= 1 ? winOf(bestMoves.line, mover, 0, WINDOW) : null;
  /** The better move makes the new queen itself: naming the move says it all. */
  const makes = (win: Win | null): boolean => win?.kind === 'promote' && !!best?.promotion;
  const winsWithBest = bestWin && !makes(bestWin) ? `, which ${winWords(bestWin, v.their, { win: 'wins', get: 'makes' })}` : '';

  // when both moves take the same piece nothing was missed: the difference is which piece takes it (told below)
  const sameCapture = !!best && !!his.captured && !!best.captured && takenOn(his) === takenOn(best);
  // how: what the best move does, or, when the code cannot say, the engine's line up to the piece that is won
  const winAt = bestMoves ? bestMoves.moves.findIndex((m) => m.color === mover && !!m.captured && bestMoves.took.includes(m.captured)) : -1;
  const missed = !!best && !!bestMoves && bestKnown && !sameCapture && bestChange >= 1 && bestChange - played.change >= 1 && !tookItAnyway(his, bestMoves.moves, winAt);

  // ----- it loses material that the best move keeps -----
  if (played.change <= -1 && reply && (!bestKnown || bestChange > played.change)) {
    const theirs = winOf(played.line, opp, 1, WINDOW);
    // the bigger half of the mistake is told first: the rook that was there to take, not the pawn that falls now
    if (missed && bestWin && bestWin.net - (theirs?.net ?? -played.change) >= CLEARLY_MORE) return missedWin(theirs);
    return losesMaterial(i, v, played, best, winsWithBest);
  }

  // ----- the player could have won material -----
  // the piece that took leaves something behind that the better take keeps: that is the reason, when the board shows how
  if (sameCapture && bestMoves && bestKnown && reply && bestChange - played.change >= 1) {
    const lost = losingCapture(played.moves);
    const where = lost < 0 ? null : takenOn(played.moves[lost]);
    if (where && !bestMoves.moves.some((x) => x.color === opp && !!x.captured && takenOn(x) === where)) {
      const why = losesMaterial(i, v, played, best, '');
      if (why.mechanism !== 'other') return why;
    }
  }
  if (missed) return missedWin(null);

  /** `theirs`: what his own move loses on top of it. */
  function missedWin(theirs: Win | null): MoveWhy {
    if (!best || !bestMoves) throw new Error('no best line');
    const how = winAt >= 0
      ? howItWins(i.fenBefore, bestMoves.moves, winAt, { you: v.you, their: v.their, they: v.they })
      : { text: '', squares: [] as string[], how: 'later' as WinHow };
    // what is named is what the moves that are told win: up to the point where the takes are over
    const win = winOf(bestMoves.line, mover, Math.max(0, winAt), WINDOW);
    const moves = win?.moves ?? bestMoves.moves.slice(0, Math.max(0, winAt) + 1);
    const won = win ? winWords(win, v.their, { win: 'won', get: 'got' }) : 'won material';
    const works = makes(win) ? '' : how.text;
    const { won: takes, given } = swap(win?.pieces ?? {});
    // the first take is all there is to win; when more is named, the moves that win it are told too
    const atOnce = winAt === 0 && !given.length && takes.length === 1 && takes[0] === best.captured;
    const line = winAt > 0 || (moves.length > 1 && (!works || !atOnce)) ? `The engine's line: ${lineInWords(moves, mover, takes)}.` : '';
    // the card gets the short form; the step (and the coach) also get the line when the piece is won a few moves later
    const summary = `${v.You} could have ${won} with ${say(best, !makes(win))}.${works ? ` ${works}` : line ? ` ${line}` : ''}`;
    const text = `${works && line ? `${summary} ${line}` : summary}${laterWords(win, v.you, { win: 'would have won', get: 'would have got' })}`;
    return {
      kind: 'missed_win',
      how: how.how,
      summary,
      steps: [
        { where: 'before', text, arrows: [arrow(best.from, best.to, 'green')], squares: how.squares.map((q) => mark(q, 'yellow')) },
        { where: 'after', text: `${v.You} played ${say(his)} instead, and ${theirs ? `${v.they} ${winWords(theirs, v.your, { win: 'win', get: 'get' })}` : 'the chance was gone'}.`, arrows: [], squares: [] },
      ],
    };
  }

  // ----- nothing is won or lost in the lines: the difference is about the position -----
  if (!best) return null;
  const both = [arrow(best.from, best.to, 'green'), arrow(his.from, his.to, 'red')];
  if (sameCapture && his.captured) {
    const same = `Both moves take the ${NAME[his.captured]} on ${takenOn(his)}. The engine rates taking with the ${NAME[best.piece]} from ${best.from} higher than taking with the ${NAME[his.piece]} from ${his.from}.`;
    return {
      kind: 'quiet', sameCapture: true, summary: same,
      steps: [{ where: 'before', text: same, arrows: both, squares: [mark(takenOn(his), 'yellow')] }, ...(reply ? [answerStep(v, reply, played.moves[2])] : [])],
    };
  }
  // what the two moves do on the board; when the board shows nothing worth a word, only the engine's order is left
  const does = quietWords(his, best, v, { played: reply, best: bestMoves?.moves[1] });
  const words = [
    does.better ? `Better was ${say(best)}: ${does.better}.` : `The engine rates ${say(best)} higher than ${say(his)}.`,
    ...(does.played ? [does.played] : []),
  ].join(' ');
  if (!reply) return { kind: 'quiet', summary: words, steps: [{ where: 'before', text: words, arrows: both, squares: [] }] };
  const lead = played.change <= -1
    ? 'Material is lost here either way.'
    : played.change >= 1
      ? 'Material is won here either way.'
      : 'Nothing is won or lost at once here.';
  const text = `${lead} ${words}`;
  return {
    kind: 'quiet',
    summary: text,
    steps: [{ where: 'before', text, arrows: both, squares: [] }, answerStep(v, reply, played.moves[2])],
  };
}

function losesMaterial(i: WhyInput, v: Voice, played: Outcome, best: Move | undefined, winsWithBest: string): MoveWhy {
  const his = played.moves[0];
  const reply = played.moves[1];
  const mover = his.color;
  const opp = other(mover);
  const them = v.they; // as the one who acts: "they win", "you win"
  const done = (mechanism: Mechanism, summary: string, steps: WhyStep[], clause = ''): MoveWhy => ({
    kind: 'loses_material', mechanism, summary, steps: [...steps, ...betterStep(best, clause || winsWithBest)],
  });

  // a pawn of the opponent's gets through
  const promo = played.moves.find((m) => m.color === opp && m.promotion);
  // the piece the player really loses: the first capture against the player in a trade the player comes out of behind
  const capAt = losingCapture(played.moves);
  if (capAt < 0) {
    const text = promo
      ? `This lets ${v.their} pawn reach the last row and become a ${NAME[promo.promotion!]}.`
      : `After this move ${them} come out ahead in material, starting with ${say(reply)}.`;
    return done(promo ? 'pawn_gets_through' : 'other', text, [{ where: 'after', text, arrows: [arrow(reply.from, reply.to, 'red')], squares: [] }]);
  }
  const cap = played.moves[capAt];
  // what they win, and the moves that win it: up to the point where the takes are over
  const win = winOf(played.line, opp, capAt, WINDOW);
  const theyWin = `${them} ${win ? winWords(win, v.your, { win: 'win', get: 'get' }) : 'win material'}`;
  const later = laterWords(win, them, { win: 'win', get: 'get' });
  const victim = cap.captured!;
  const capturer = cap.piece;
  const S = takenOn(cap);
  // taken a little later in the line, but it could be taken at once, at a gain: then the check or the trade that
  // comes first is not the reason, and the move is read as if the piece were taken straight away
  const capUciNow = cap.from + cap.to + (cap.promotion ?? '');
  const atOnce = capAt === 1 || (
    played.moves.slice(1, capAt).every((x) => ![x.from, x.to].some((q) => q === S || q === cap.from || q === cap.to))
    && seeGain(his.after, capUciNow) >= 1
  );
  const T = cap.from;
  const before = load(i.fenBefore)!;
  const after = load(his.after)!;
  const vName = NAME[victim];
  const cName = NAME[capturer];
  const takes = [arrow(T, cap.to, 'red')];

  if (atOnce) {
    // ----- the reply takes it at once (or could) -----
    const defAfter = after.attackers(S as Square, mover);
    const attAfter = after.attackers(S as Square, opp);
    if (S === his.to) {
      // the piece the player moved is taken where it now stands
      const cheaper = valueOf(capturer) < valueOf(victim);
      let text: string;
      if (his.captured && valueOf(his.piece) > valueOf(his.captured)) {
        text = `${v.Your} ${NAME[his.piece]} took a ${NAME[his.captured]} on ${S}, but that ${NAME[his.captured]} was protected: ${v.their} ${cName} on ${T} takes back, and a ${NAME[his.piece]} is worth more than a ${NAME[his.captured]}.`;
      } else {
        const tail = defAfter.length === 0
          ? ', and nothing protects it there'
          : !canTakeBack(his.after, cap.from + cap.to + (cap.promotion ?? ''))
            ? ', and nothing can take back there'
            : cheaper
              ? `. A ${cName} is worth less than a ${vName}, so it does not help that the ${vName} is protected`
              : attAfter.length > defAfter.length ? ', and it is attacked more times than it is protected' : '';
        text = `${v.Your} ${vName} on ${S} can be taken by ${v.their} ${cName} on ${T}${tail}.`;
      }
      return done('moved_into_capture', text, [{ where: 'after', text, arrows: takes, squares: [mark(S, 'red')] }]);
    }
    const attBefore = before.attackers(S as Square, opp);
    const defBefore = before.attackers(S as Square, mover);
    if (!attBefore.includes(T as Square)) {
      // the attacker did not reach it before: the move opened the way
      if (between(T, S).includes(his.from)) {
        const s1 = `${v.Your} ${NAME[his.piece]} on ${his.from} was standing between ${v.their} ${cName} on ${T} and ${v.your} ${vName} on ${S}.`;
        const s2 = `When it moved, the line opened, and ${v.their} ${cName} takes ${v.your} ${vName}.`;
        return done('opened_line', `Moving ${v.your} ${NAME[his.piece]} opened the line from ${v.their} ${cName} to ${v.your} ${vName} on ${S}.`, [
          { where: 'before', text: s1, arrows: [arrow(T, S, 'yellow')], squares: [mark(his.from, 'yellow')] },
          { where: 'after', text: s2, arrows: takes, squares: [mark(S, 'red')] },
        ]);
      }
    } else {
      const capUci = cap.from + cap.to + (cap.promotion ?? '');
      const flipped = nullMoveFen(i.fenBefore);
      if (flipped && seeGain(flipped, capUci) >= 1) {
        // it could already be taken before the move
        const tail = defBefore.length === 0
          ? ', and nothing protected it'
          : !canTakeBack(flipped, capUci)
            ? ', and nothing could take back there'
            : valueOf(capturer) < valueOf(victim)
              ? `. A ${cName} is worth less than a ${vName}, so protecting it was not enough`
              : attBefore.length > defBefore.length ? ', and it was attacked more times than it was protected' : ', and the trade on that square loses material';
        const s1 = `${v.Their} ${cName} on ${T} was already attacking ${v.your} ${vName} on ${S}${tail}.`;
        const s2 = `${v.Your} move did not deal with it, so ${v.their} ${cName} takes the ${vName}.`;
        let clause = '';
        if (best) {
          const afterBest = load(best.after);
          if (best.to === T) clause = `: it takes the ${cName} that attacks ${v.your} ${vName}`;
          else if (best.from === S) clause = `: the ${vName} moves out of danger`;
          else if (afterBest && between(T, S).includes(best.to)) clause = ': it blocks the attack';
          else if (afterBest && afterBest.attackers(S as Square, mover).length > defBefore.length) clause = `: it protects the ${vName}`;
          // a take that also wins something says both
          if (clause && best.captured && best.to !== T) clause += winsWithBest.replace(', which', ' and');
        }
        return done('ignored_threat', `${v.Their} ${cName} was already attacking ${v.your} ${vName} on ${S}, and this move did not save it.`, [
          { where: 'before', text: s1, arrows: [arrow(T, S, 'red')], squares: [mark(S, 'red')] },
          { where: 'after', text: s2, arrows: takes, squares: [mark(S, 'red')] },
        ], clause || winsWithBest);
      }
      const now = defAfter.length === 0 ? `nothing protects the ${vName}` : `the ${vName} is not protected enough`;
      if (defBefore.includes(his.from) && !defAfter.includes(his.to)) {
        // the piece the player moved was protecting it
        const only = defBefore.length === 1;
        const s1 = `Before ${v.your} move, ${v.your} ${NAME[his.piece]} on ${his.from} was ${only ? 'the only piece protecting' : 'protecting'} ${v.your} ${vName} on ${S}.`;
        const s2 = `${v.You} moved it to ${his.to}. Now ${now}, so ${v.their} ${cName} takes it.`;
        const keeps = best && best.from !== his.from ? `, and the ${NAME[his.piece]} keeps protecting the ${vName}` : '';
        return done('left_unprotected', `${v.Your} ${NAME[his.piece]} stopped protecting ${v.your} ${vName} on ${S}, so ${v.their} ${cName} takes it.`, [
          { where: 'before', text: s1, arrows: [arrow(his.from, S, 'blue')], squares: [mark(S, 'yellow')] },
          { where: 'after', text: s2, arrows: takes, squares: [mark(S, 'red')] },
        ], winsWithBest || keeps);
      }
      const blocked = defBefore.find((x) => x !== his.from && !defAfter.includes(x) && between(x, S).includes(his.to));
      if (blocked && !defAfter.includes(his.to)) {
        // the piece the player moved now stands in the way of the player's own protector
        const guard = NAME[before.get(blocked)!.type];
        const s1 = `Before ${v.your} move, ${v.your} ${guard} on ${blocked} was protecting ${v.your} ${vName} on ${S}.`;
        const s2 = `${v.Your} ${NAME[his.piece]} on ${his.to} now stands in the way. Now ${now}, so ${v.their} ${cName} takes it.`;
        return done('blocked_protector', `${v.Your} ${NAME[his.piece]} got in the way of ${v.your} ${guard}, which was protecting ${v.your} ${vName} on ${S}.`, [
          { where: 'before', text: s1, arrows: [arrow(blocked, S, 'blue')], squares: [mark(S, 'yellow')] },
          { where: 'after', text: s2, arrows: takes, squares: [mark(S, 'red'), mark(his.to, 'yellow')] },
        ]);
      }
    }
    const text = `After this move ${v.their} ${cName} takes ${v.your} ${vName} on ${S}, and ${theyWin}.`;
    return done('other', text, [{ where: 'after', text: text + later, arrows: takes, squares: [mark(S, 'red')] }]);
  }

  // ----- the piece is lost a little later: the reply sets it up -----
  const afterReply = load(reply.after)!;
  const replyPiece = reply.promotion ?? reply.piece;
  const check = reply.san.includes('+');
  const first = [arrow(reply.from, reply.to, 'red')];
  const victimStood = after.get(S as Square);
  const victimMark = victimStood && victimStood.color === mover && victimStood.type === victim ? [mark(S, 'red')] : [];

  // a fork: the piece that just moved attacks two targets, and takes one of them
  const targets: { square: string; type: PieceSymbol }[] = [];
  for (const row of afterReply.board()) for (const p of row) {
    if (!p || p.color !== mover) continue;
    if (!afterReply.attackers(p.square, opp).includes(reply.to)) continue;
    const guarded = afterReply.attackers(p.square, mover).length > 0;
    if (p.type === 'k' || valueOf(p.type) > valueOf(replyPiece) || !guarded) targets.push({ square: p.square, type: p.type });
  }
  if (targets.length >= 2 && cap.from === reply.to && targets.some((t) => t.square === cap.to)) {
    targets.sort((a, b) => valueOf(b.type) - valueOf(a.type));
    const [t1, t2] = [targets[0], targets.find((t) => t.square === cap.to && t !== targets[0]) ?? targets[1]];
    const text = `After this move ${v.their} ${NAME[reply.piece]} goes to ${reply.to}${check ? ' with check' : ''}. From there it attacks ${v.your} ${NAME[t1.type]} and ${v.your} ${NAME[t2.type]} at the same time, and ${v.you} can only save one.`;
    return done('fork', `This lets ${v.their} ${NAME[reply.piece]} attack ${v.your} ${NAME[t1.type]} and ${v.your} ${NAME[t2.type]} at the same time from ${reply.to}.`, [
      { where: 'after', text, arrows: first, squares: [mark(t1.square, 'red'), mark(t2.square, 'red')] },
    ]);
  }
  // the reply takes the only protector, then the piece
  const guards = after.attackers(S as Square, mover);
  if (reply.captured && guards.length === 1 && guards[0] === reply.to && victimMark.length) {
    const text = `After this move ${v.their} ${NAME[reply.piece]} takes ${v.your} ${NAME[reply.captured]} on ${reply.to}, which was the only protector of ${v.your} ${vName} on ${S}. Then ${them} take the ${vName} too.`;
    return done('removed_protector', `This lets ${v.them} take the only protector of ${v.your} ${vName} on ${S}, and then the ${vName}.`, [
      { where: 'after', text, arrows: first, squares: victimMark },
    ]);
  }
  if (!check && !reply.captured && victimMark.length && cap.to === S) {
    const by = newAttacker(after, afterReply, S as Square, reply);
    if (by) {
      const stuck = victim !== 'p' && !hasSafeMove(reply.after, S);
      const attacks = by === reply.to ? ' and attacks' : `, and now ${v.their} ${NAME[afterReply.get(by)!.type]} on ${by} attacks`;
      const text = `After this move ${v.their} ${NAME[reply.piece]} goes to ${reply.to}${attacks} ${v.your} ${vName} on ${S}. ${stuck ? 'It has no safe square to go to' : "In the engine's line it cannot be saved"}, so ${them} win it.`;
      return done('trapped', `This lets ${v.them} attack ${v.your} ${vName} on ${S} with ${say(reply)}${stuck ? ', and it has no safe square to go to' : ''}.`, [
        { where: 'after', text, arrows: first, squares: victimMark },
      ]);
    }
  }
  // a check is the reason only when the piece falls straight after it: nothing but checks until it is taken
  if (check && played.moves.slice(1, capAt).every((x) => x.color === mover || x.san.includes('+'))) {
    const text = `After this move ${v.their} ${NAME[reply.piece]} gives check on ${reply.to}. Once ${v.you} answer the check, ${them} take ${v.your} ${vName}.`;
    return done('check_then_take', `This lets ${v.them} give check and then take ${v.your} ${vName}.`, [
      { where: 'after', text, arrows: first, squares: victimMark },
    ]);
  }
  const text = `After this move ${theyWin}. The engine's line: ${lineInWords((win?.moves ?? played.moves.slice(0, capAt + 1)).slice(1), opp, win ? swap(win.pieces).won : [])}.${later}`;
  return done('other', `After this move ${theyWin}. It starts with ${say(reply)}.`, [{ where: 'after', text, arrows: first, squares: victimMark }]);
}

/** The steps as plain fact lines for the coach. */
export function whyFacts(w: MoveWhy): string[] {
  return w.steps.map((s, k) => `Step ${k + 1} (on the position ${s.where} the player's move): ${s.text}`);
}

export const WHY_KIND_WORDS: Record<WhyKind, string> = {
  allows_mate: 'it allows checkmate',
  loses_material: 'it loses material',
  missed_mate: 'a checkmate was missed',
  missed_win: 'a chance to win material was missed',
  quiet: 'nothing is won or lost at once: the difference is about the position',
};

export { up as capitalise };
