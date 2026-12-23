// Why a move cannot be played, in plain words: the piece is pinned, the king is in check, something stands in the way, or the
// piece does not go there. Read from the board by the rules of chess alone, so that nobody is told to play a move that the
// board will not take.
import type { Chess, PieceSymbol, Square } from 'chess.js';
import type { Color } from '../contracts/types';
import { legalMoves, load, ROLE } from './board';
import { between } from './say';

type Side = 'w' | 'b';

/** What is known of the move he means: as much of it as was said. */
export interface Wanted {
  piece?: PieceSymbol;
  from?: string;
  file?: string;
  rank?: string;
  to?: string;
  /** What it was to take, when no square was named. */
  victim?: PieceSymbol;
  takes?: true;
  castle?: true | 'k' | 'q';
}

/** One reason. The higher the rank, the more it says: a pin is worth telling, "it does not go there" is the last resort. */
interface Reason { rank: number; text: string }

interface Voice { me: Side; whose: (s: Side) => string }
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const at = (sq: string): [number, number] => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];

function piecesOf(c: Chess, side: Side): { square: Square; type: PieceSymbol }[] {
  return c.board().flat().flatMap((p) => (p && p.color === side ? [{ square: p.square, type: p.type }] : []));
}

/** Can a piece of this kind go like that on an empty board? */
function goesLikeThat(type: PieceSymbol, from: string, to: string): boolean {
  const [af, ar] = at(from), [bf, br] = at(to);
  const f = Math.abs(bf - af), r = Math.abs(br - ar);
  if (type === 'n') return (f === 1 && r === 2) || (f === 2 && r === 1);
  if (type === 'k') return Math.max(f, r) === 1;
  return (type !== 'b' && (f === 0) !== (r === 0)) || (type !== 'r' && f === r && f > 0);
}

/** Why this one piece cannot go to that square. Null: it can. */
function reasonFor(c: Chess, from: Square, to: Square, v: Voice): Reason | null {
  const p = c.get(from);
  if (!p) return null;
  const mine = p.color, them = other(mine);
  const named = (sq: Square, own = false): string => { const x = c.get(sq)!; return `${v.whose(x.color)}${own && x.color === mine ? ' own' : ''} ${ROLE[x.type]}`; };
  const it = `${capital(v.whose(mine))} ${ROLE[p.type]} on ${from}`;
  const there = c.get(to);
  const no = (rank: number, text: string): Reason => ({ rank, text });
  const far = no(1, `${it} can't get to ${to} in one move.`);

  if (p.type === 'p') {
    const [af, ar] = at(from), [bf, br] = at(to);
    const up = (br - ar) * (mine === 'w' ? 1 : -1), side = Math.abs(bf - af);
    const first = ar === (mine === 'w' ? 1 : 6);
    if (side === 0 && up >= 1 && up <= 2) {
      const blocker = [...between(from, to), to].find((sq) => c.get(sq));
      if (blocker) return no(3, `${it} can't go forward: ${named(blocker, true)} on ${blocker} stands in front of it, and a pawn only takes diagonally.`);
      if (up === 2 && !first) return no(2, `${it} can only go one step: the two steps are for its first move.`);
    } else if (side === 1 && up === 1) {
      const passing = c.fen().split(' ')[3] === to;
      if (there?.color === mine) return no(2, `${capital(named(to, true))} stands on ${to}.`);
      if (!there && !passing) return no(2, `${it} goes diagonally only when it takes something, and ${to} is empty.`);
    } else return far;
  } else {
    if (!goesLikeThat(p.type, from, to)) return far;
    const blocker = p.type === 'n' || p.type === 'k' ? undefined : between(from, to).find((sq) => c.get(sq));
    if (blocker) return no(3, `${it} can't get to ${to}: ${named(blocker, true)} on ${blocker} is in the way.`);
    if (there?.color === mine) return no(2, `${capital(named(to, true))} stands on ${to}.`);
  }

  // it goes like that and the way is free: then only the king can forbid it
  const king = c.findPiece({ type: 'k', color: mine })[0];
  const then = load(c.fen());
  if (!king || !then) return null;
  then.remove(from);
  then.remove(to);
  then.put(p, to);
  const home = p.type === 'k' ? to : king;
  const hits = then.attackers(home, them);
  if (!hits.length) return null;
  const by = (sq: Square): string => `${named(sq)} on ${sq}`;
  if (p.type === 'k') {
    return no(4, there ? `${capital(v.whose(mine))} king can't take on ${to}: ${by(hits[0])} protects that ${ROLE[there.type]}.` : `${capital(v.whose(mine))} king can't go to ${to}: ${by(hits[0])} looks at that square.`);
  }
  const now = c.attackers(king, them);
  const pinner = hits.find((sq) => !now.includes(sq));
  if (pinner) return no(5, `${it} is pinned: it stands between ${v.whose(mine)} king and ${by(pinner)}, so it can't go there.`);
  return no(4, `${capital(v.whose(mine))} king is in check from ${by(hits[0])}, and that move doesn't stop it.`);
}

/** Why the king cannot castle on this side. Null: it can. */
function noCastling(c: Chess, wing: 'k' | 'q', v: Voice): Reason | null {
  const mine = c.turn(), them = other(mine);
  const row = mine === 'w' ? '1' : '8';
  const way = wing === 'k' ? 'short' : 'long';
  const you = v.whose(mine) === 'your' ? 'You' : 'They';
  const no = (rank: number, text: string): Reason => ({ rank, text });
  const by = (sq: Square): string => `${v.whose(them)} ${ROLE[c.get(sq)!.type]} on ${sq}`;
  if (!c.getCastlingRights(mine)[wing]) return no(1, `${you} can't castle ${way} any more: the king or that rook has moved before.`);
  const blocker = (wing === 'k' ? ['f', 'g'] : ['d', 'c', 'b']).map((f) => `${f}${row}` as Square).find((sq) => c.get(sq));
  if (blocker) { const b = c.get(blocker)!; return no(3, `${you} can't castle ${way} yet: ${v.whose(b.color)} ${ROLE[b.type]} on ${blocker} is in the way.`); }
  const [check] = c.attackers(`e${row}` as Square, them);
  if (check) return no(4, `${you} can't castle out of a check, and ${by(check)} gives one.`);
  for (const f of wing === 'k' ? ['f', 'g'] : ['d', 'c']) {
    const [hit] = c.attackers(`${f}${row}` as Square, them);
    if (hit) return no(4, `${you} can't castle ${way} now: ${by(hit)} looks at ${f}${row}, and the king has to cross only squares that are not attacked.`);
  }
  return null;
}

const strongest = (xs: (Reason | null)[]): Reason | undefined => xs.filter((x): x is Reason => !!x).sort((a, b) => b.rank - a.rank)[0];

/**
 * Why the side to move cannot play what he means, said to `me` ("your knight", "their queen"). Null: it can be played, or
 * nobody can tell which move he means.
 */
export function whyNot(fen: string, w: Wanted, me: Color): string | null {
  const c = load(fen);
  if (!c) return null;
  const mine = c.turn();
  const v: Voice = { me: me === 'white' ? 'w' : 'b', whose: (s) => (s === (me === 'white' ? 'w' : 'b') ? 'your' : 'their') };
  const all = legalMoves(c);
  if (w.castle) {
    const wings = w.castle === true ? (['k', 'q'] as const) : [w.castle];
    // the king goes two squares
    if (all.some((m) => m.piece === 'k' && wings.some((x) => at(m.to)[0] - at(m.from)[0] === (x === 'k' ? 2 : -2)))) return null;
    return strongest(wings.map((x) => noCastling(c, x, v)))?.text ?? null;
  }
  const own = piecesOf(c, mine).filter((p) => (!w.piece || p.type === w.piece) && (!w.from || p.square === w.from) && (!w.file || p.square[0] === w.file) && (!w.rank || p.square[1] === w.rank));
  const targets: Square[] = w.to ? [w.to as Square] : w.victim ? piecesOf(c, other(mine)).filter((p) => p.type === w.victim).map((p) => p.square) : [];
  const Whose = v.whose(mine) === 'your' ? 'You have' : 'They have';
  if (!own.length) return w.piece && !w.from && !w.file && !w.rank ? `${Whose} no ${ROLE[w.piece]} left on the board.` : null;
  if (!targets.length) return w.victim ? `${v.whose(mine) === 'your' ? 'They have' : 'You have'} no ${ROLE[w.victim]} left to take.` : null;
  if (all.some((m) => targets.includes(m.to) && own.some((p) => p.square === m.from))) return null;
  // a pawn that is far from the square was not meant, when there is one that could get near it
  const near = (p: { square: Square; type: PieceSymbol }, to: Square): boolean => p.type !== 'p' || Math.abs(at(p.square)[0] - at(to)[0]) <= 1;
  const found = targets.flatMap((to) => own.filter((p) => near(p, to)).map((p) => reasonFor(c, p.square, to, v)));
  const best = strongest(found);
  // without a piece he may mean any of them: only a reason that the king gives is about one piece alone
  if (!w.piece && !w.from) return best && best.rank >= 4 ? best.text : null;
  if (best && best.rank > 1) return best.text;
  if (own.length === 1 && best && w.to) return best.text;
  const kind = `${ROLE[w.piece ?? own[0].type]}`;
  const none = own.length === 1 ? `${capital(v.whose(mine))} ${kind} on ${own[0].square}` : `None of ${v.whose(mine)} ${kind}s`;
  return w.to ? `${none} can${own.length === 1 ? '\'t' : ''} get to ${w.to} in one move.` : `${none} can${own.length === 1 ? '\'t' : ''} take a ${ROLE[w.victim!]} now.`;
}

/** What he means as a written move: "Nf4", "exd5", "O-O". Null: he named no square. */
export function writeWanted(w: Wanted): string | null {
  if (w.castle) return w.castle === 'q' ? 'O-O-O' : 'O-O';
  if (!w.to) return null;
  const who = w.piece && w.piece !== 'p' ? w.piece.toUpperCase() : w.takes && w.file ? w.file : '';
  return `${who}${w.takes && who ? 'x' : ''}${w.to}`;
}

const SAN_RE = /^(O-O-O|O-O)|^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?[QRBN])?$/;
const UCI_RE = /^([a-h][1-8])([a-h][1-8])[qrbn]?$/;

/** A move as a tool writes it ("Nf4", "exd5", "O-O", "e2e4"), taken apart. Null: it is no move at all. */
export function wantedOf(fen: string, text: string): Wanted | null {
  const t = text.trim().replace(/^\d+\.(\.\.|…)?\s*/, '').replace(/^(\.\.\.|…)/, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/[+#!?]+$/, '');
  const uci = UCI_RE.exec(t);
  if (uci) { const p = load(fen)?.get(uci[1] as Square); return p ? { piece: p.type, from: uci[1], to: uci[2] } : null; }
  const m = SAN_RE.exec(t);
  if (!m) return null;
  if (m[1]) return { castle: m[1] === 'O-O' ? 'k' : 'q' };
  return { piece: (m[2]?.toLowerCase() ?? 'p') as PieceSymbol, ...(m[3] ? { file: m[3] } : {}), ...(m[4] ? { rank: m[4] } : {}), to: m[5], ...(t.includes('x') ? { takes: true as const } : {}) };
}
