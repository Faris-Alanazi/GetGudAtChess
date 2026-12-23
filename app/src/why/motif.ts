// Tactics named by the board (the three questions, src/why). A motif is named only when the board right after the
// move proves its shape, and only when the engine line that follows takes one of the pieces the shape aims at: a fork
// whose line takes neither forked piece is no fork worth naming. The callers prove separately that the line wins
// (src/core/line.ts settleLine and the engine's score). Anything else is said plainly ("wins a knight").
import type { Chess, Color, PieceSymbol, Square } from 'chess.js';
import { load, playUci } from '../core/board';
import { worldFor } from '../core/trade';

const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const PIECE_NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export interface Target { square: Square; type: PieceSymbol }
export type Motif =
  | { kind: 'fork'; targets: [Target, Target] }
  /** The move pins `pinned` to the more valuable piece (or king) behind it. */
  | { kind: 'pin'; pinned: Target; behind: Target }
  /** The move attacks a piece that is pinned already and cannot run. */
  | { kind: 'pinned'; pinned: Target }
  /** The move attacks a valuable piece (or the king) with a cheaper one behind it on the same line. */
  | { kind: 'skewer'; front: Target; behind: Target }
  /** The move steps out of the way of another piece, which now attacks `target`. */
  | { kind: 'discovered'; target: Target }
  | { kind: 'discoveredCheck' }
  | { kind: 'doubleCheck' }
  /** The move attacks a piece that has no safe square left. */
  | { kind: 'trapped'; target: Target }
  /** A checkmate by a rook or queen along the mated king's own back rank. */
  | { kind: 'backRank' };
export type MotifKind = Motif['kind'];

const FILES = 'abcdefgh';
const at = (sq: Square): [number, number] => [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
const sqOf = (f: number, r: number): Square | null => (f < 0 || f > 7 || r < 0 || r > 7 ? null : (`${FILES[f]}${r + 1}` as Square));
const SLIDER = (t: PieceSymbol) => t === 'b' || t === 'r' || t === 'q';
const attacks = (c: Chess, from: Square, to: Square, side: Color) => c.attackers(to, side).includes(from);

function piecesOf(c: Chess, side: Color): Target[] {
  const out: Target[] = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === side) out.push({ square: p.square, type: p.type });
  return out;
}

/** The first piece beyond `through`, on the line from `from` through it, or null (`from` and `through` must share a line). */
function beyond(c: Chess, from: Square, through: Square): { square: Square; color: Color; type: PieceSymbol } | null {
  const [f0, r0] = at(from);
  const [f1, r1] = at(through);
  const df = Math.sign(f1 - f0);
  const dr = Math.sign(r1 - r0);
  if ((df !== 0 && dr !== 0 && Math.abs(f1 - f0) !== Math.abs(r1 - r0))) return null;
  for (let f = f1 + df, r = r1 + dr; ; f += df, r += dr) {
    const s = sqOf(f, r);
    if (!s) return null;
    const p = c.get(s);
    if (p) return { square: s, color: p.color, type: p.type };
  }
}

/** Is `mid` strictly between `a` and `b` on one straight line? */
function between(a: Square, b: Square, mid: Square): boolean {
  const [fa, ra] = at(a);
  const [fb, rb] = at(b);
  const [fm, rm] = at(mid);
  const df = Math.sign(fb - fa);
  const dr = Math.sign(rb - ra);
  if (df !== 0 && dr !== 0 && Math.abs(fb - fa) !== Math.abs(rb - ra)) return false;
  for (let f = fa + df, r = ra + dr; f !== fb || r !== rb; f += df, r += dr) if (f === fm && r === rm) return true;
  return false;
}

/** Is the piece on `sq` (of `side`) pinned by a slider of the other side to its king or to a more valuable piece? */
function isPinned(c: Chess, sq: Square, side: Color): boolean {
  const me = c.get(sq);
  if (!me || me.type === 'k') return false;
  const them: Color = side === 'w' ? 'b' : 'w';
  for (const a of c.attackers(sq, them)) {
    const p = c.get(a);
    if (!p || !SLIDER(p.type)) continue;
    const back = beyond(c, a, sq);
    if (back && back.color === side && (back.type === 'k' || VAL[back.type] > VAL[me.type])) return true;
  }
  return false;
}

/** Could the piece on `sq` step to a square where it is not lost? (It is `side`'s move in `c`.) */
function hasSafeSquare(c: Chess, sq: Square, side: Color): boolean {
  const me = c.get(sq);
  if (!me) return false;
  const them: Color = side === 'w' ? 'b' : 'w';
  for (const m of c.moves({ square: sq, verbose: true })) {
    const c2 = load(c.fen());
    if (!c2 || !playUci(c2, m.from + m.to + (m.promotion ?? ''))) continue;
    const hitters = c2.attackers(m.to, them).map((s) => c2.get(s)!.type);
    if (!hitters.length) return true;
    // a square only cheaper-or-equal pieces of theirs hit, where it is defended, is an even trade at worst
    const defended = c2.attackers(m.to, side).length > 0;
    if (defended && hitters.every((t) => VAL[t] >= VAL[me.type])) return true;
    // taking something at least as valuable is no loss either
    if (m.captured && VAL[m.captured] >= VAL[me.type]) return true;
  }
  return false;
}

/**
 * The motif of `uci` played in `fen`, proved on the board after it. `later`: the engine line after the move (uci);
 * the motif counts only when the mover then takes one of the pieces it aims at within `window` half-moves (for a
 * discovered or double check, any take). `later: 'any'` checks the shape alone (is the fork still there after another
 * move order?). Null when nothing is proved.
 */
export function motifOf(fen: string, uci: string, later: readonly string[] | 'any' = [], window = 8): Motif | null {
  const before = load(fen);
  const c = load(fen);
  if (!before || !c) return null;
  const m = playUci(c, uci);
  if (!m) return null;
  const S = m.color;
  const O: Color = S === 'w' ? 'b' : 'w';
  const mover = c.get(m.to as Square);
  if (!mover) return null;

  // the squares where the mover takes something later in the line
  const seen = new Set<string>();
  const walk = load(c.fen());
  for (const u of later === 'any' ? [] : later.slice(0, window)) {
    const x = walk && playUci(walk, u);
    if (!x) break;
    if (x.color === S && x.captured) seen.add(x.to);
  }
  const taken = { has: (sq: string) => later === 'any' || seen.has(sq), size: later === 'any' ? 1 : seen.size };
  const theirs = piecesOf(c, O);
  const hitByMover = theirs.filter((t) => attacks(c, m.to as Square, t.square, S));

  // double and discovered check: the king is attacked by a piece that did not move. In castling the rook moved too
  // (chess.js reports only the king's move), so its check is a plain check (O-O-O+ is
  // not "a discovered check").
  const king = theirs.find((t) => t.type === 'k');
  if (king && c.inCheck()) {
    const castle = m.flags.includes('k') || m.flags.includes('q');
    const moved: string[] = castle ? [m.to, `${m.flags.includes('k') ? 'f' : 'd'}${m.to[1]}`] : [m.to];
    const checkers = c.attackers(king.square, S);
    const others = checkers.filter((s) => !moved.includes(s));
    if (others.length && taken.size) return checkers.some((s) => moved.includes(s)) ? { kind: 'doubleCheck' } : { kind: 'discoveredCheck' };
  }

  // fork: the moved piece hits two pieces it can win (the king, a more valuable piece, or an undefended one)
  const forked = hitByMover.filter((t) => t.type === 'k' || VAL[t.type] > VAL[mover.type] || c.attackers(t.square, O).length === 0);
  if (forked.length >= 2 && forked.some((t) => t.type !== 'k' && taken.has(t.square))) {
    const two = [...forked].sort((a, b) => VAL[b.type] - VAL[a.type]).slice(0, 2) as [Target, Target];
    return { kind: 'fork', targets: two };
  }

  if (SLIDER(mover.type)) {
    for (const t of hitByMover) {
      const back = beyond(c, m.to as Square, t.square);
      if (!back || back.color !== O) continue;
      // skewer: the front piece is worth more (or is the king) and the cheaper one behind it is taken
      if ((t.type === 'k' || VAL[t.type] > VAL[back.type]) && back.type !== 'k' && taken.has(back.square)) {
        return { kind: 'skewer', front: t, behind: { square: back.square, type: back.type } };
      }
      // pin: the piece in front is worth less than the one behind (or the king), and it is then taken
      if (t.type !== 'k' && (back.type === 'k' || VAL[back.type] > VAL[t.type]) && taken.has(t.square)) {
        return { kind: 'pin', pinned: t, behind: { square: back.square, type: back.type } };
      }
    }
  }

  // a pinned piece attacked by the move, then taken
  for (const t of hitByMover) {
    if (t.type === 'k' || !taken.has(t.square)) continue;
    if (isPinned(c, t.square, O) && (VAL[mover.type] < VAL[t.type] || c.attackers(t.square, O).length === 0)) return { kind: 'pinned', pinned: t };
  }

  // discovered attack: another piece of the mover now hits a piece through the square the move left
  for (const t of theirs) {
    if (t.type === 'k' || !taken.has(t.square)) continue;
    for (const a of c.attackers(t.square, S)) {
      if (a === m.to || before.attackers(t.square, S).includes(a)) continue;
      if (between(a, t.square, m.from as Square)) return { kind: 'discovered', target: t };
    }
  }

  // trapped: a piece that is then taken has no safe square left, and the move took its last one away (or attacks it).
  // Not after a check: in check a piece may only block or take, so it "has no safe square" only because of the check
  // (Bc4+ then Nxa5 does not "trap their rook"). The line still says "wins a rook".
  if (c.inCheck()) return null;
  const was = worldFor(fen, O);
  for (const t of theirs) {
    if (t.type === 'k' || t.type === 'p' || !taken.has(t.square) || hasSafeSquare(c, t.square, O)) continue;
    const hit = hitByMover.some((x) => x.square === t.square) && (VAL[mover.type] < VAL[t.type] || c.attackers(t.square, O).length === 0);
    if (hit || (was && hasSafeSquare(was, t.square, O))) return { kind: 'trapped', target: t };
  }
  return null;
}

/** A line that ends in checkmate: is it a back-rank mate (a rook or queen mating along the king's own first rank)? */
export function backRankMate(fen: string, line: readonly string[]): boolean {
  const c = load(fen);
  if (!c) return false;
  let last: ReturnType<typeof playUci> = null;
  for (const u of line) {
    last = playUci(c, u);
    if (!last) return false;
    if (c.isCheckmate()) break;
  }
  if (!last || !c.isCheckmate() || (last.piece !== 'r' && last.piece !== 'q')) return false;
  const mated = c.turn();
  const kingSq = piecesOf(c, mated).find((t) => t.type === 'k')?.square;
  const back = mated === 'w' ? '1' : '8';
  return !!kingSq && kingSq[1] === back && last.to[1] === back;
}

/**
 * The motif in words, as a verb and its object, so a caller can say "…d5 forks your bishop and knight" or "they
 * threaten …Nc2+, which would fork your king and rook". `whose`: whose pieces it aims at ("your" or "their").
 */
export function motifPhrase(mo: Motif, whose: 'your' | 'their'): { verb: string; rest: string } {
  const n = (t: Target) => PIECE_NAME[t.type];
  switch (mo.kind) {
    case 'fork': return { verb: 'fork', rest: `${whose} ${n(mo.targets[0])} and ${n(mo.targets[1])}` };
    case 'pin': return { verb: 'pin', rest: `${whose} ${n(mo.pinned)} to ${whose} ${n(mo.behind)}` };
    case 'pinned': return { verb: 'attack', rest: `${whose} pinned ${n(mo.pinned)}` };
    case 'skewer': return { verb: 'skewer', rest: `${whose} ${n(mo.front)} and the ${n(mo.behind)} behind it` };
    case 'discovered': return { verb: 'uncover', rest: `an attack on ${whose} ${n(mo.target)}` };
    case 'discoveredCheck': return { verb: 'give', rest: 'a discovered check' };
    case 'doubleCheck': return { verb: 'give', rest: 'double check' };
    case 'trapped': return { verb: 'trap', rest: `${whose} ${n(mo.target)}` };
    case 'backRank': return { verb: 'mate', rest: 'on the back rank' };
  }
}
/** "forks your bishop and knight" (`would`: "would fork your bishop and knight"). */
export function motifWords(mo: Motif, whose: 'your' | 'their', would = false): string {
  const { verb, rest } = motifPhrase(mo, whose);
  return would ? `would ${verb} ${rest}` : `${verb === 'mate' ? 'mates' : `${verb}s`} ${rest}`;
}
/** The squares of the pieces a motif aims at (shown in the question's colour on its board). */
export function motifSquares(mo: Motif): string[] {
  switch (mo.kind) {
    case 'fork': return mo.targets.map((t) => t.square);
    case 'pin': return [mo.pinned.square, mo.behind.square];
    case 'pinned': return [mo.pinned.square];
    case 'skewer': return [mo.front.square, mo.behind.square];
    case 'discovered': case 'trapped': return [mo.target.square];
    default: return [];
  }
}

/** The bare verb for "…d5 no longer forks". */
export const motifVerb = (mo: Motif): string => {
  const v = motifPhrase(mo, 'their').verb;
  return v === 'give' || v === 'uncover' || v === 'attack' ? 'works' : `${v}s`;
};
