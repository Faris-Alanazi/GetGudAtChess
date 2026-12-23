// Quiet moves in words: what a move does, what the better one does that the played one does not, and what the played one
// did. Only facts that anyone can check on the board. Whether they are the engine's reason nobody can prove, so no sentence
// says "because".
import type { Move, PieceSymbol, Square } from 'chess.js';
import { load, moveToUci, nullMoveFen, seeGain, valueOf } from './board';
import { phaseOf } from './phases';
import { quietDetail, reach } from './quiet';
import { stops } from './stops';
import { pinOf } from './trade';

type Side = 'w' | 'b';
const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** So many points ahead or behind that a trade matters. */
const LEAD = 2;

/** "a knight and two bishops", the strongest first; one piece alone gets `single`: "your knight". */
export function pieceList(types: readonly PieceSymbol[], single = 'a'): string {
  const sorted = types.slice().sort((a, b) => valueOf(b) - valueOf(a) || 'qrnbpk'.indexOf(a) - 'qrnbpk'.indexOf(b));
  if (sorted.length === 1) return `${single} ${NAME[sorted[0]]}`;
  const groups = [...new Set(sorted)].map((t) => {
    const n = sorted.filter((x) => x === t).length;
    return n === 1 ? `a ${NAME[t]}` : `${COUNT[n] ?? n} ${NAME[t]}s`;
  });
  return groups.length === 1 ? groups[0] : `${groups.slice(0, -1).join(', ')} and ${groups[groups.length - 1]}`;
}

// ---------- the board ----------

const HOME = {
  w: { b1: 'n', g1: 'n', c1: 'b', f1: 'b' },
  b: { b8: 'n', g8: 'n', c8: 'b', f8: 'b' },
} as const satisfies Record<Side, Partial<Record<Square, PieceSymbol>>>;
const isHome = (m: Move): boolean => (HOME[m.color] as Partial<Record<Square, PieceSymbol>>)[m.from] === m.piece;
const castles = (m: Move): boolean => m.isKingsideCastle() || m.isQueensideCastle();
const file = (sq: string): number => sq.charCodeAt(0) - 97;
/** The row as the side counts it: 1 is its own back row, 8 the last. */
const row = (sq: string, side: Side): number => (side === 'w' ? Number(sq[1]) : 9 - Number(sq[1]));
const foe = (side: Side): Side => (side === 'w' ? 'b' : 'w');

interface Man { sq: Square; type: PieceSymbol; side: Side }
const men = (fen: string): Man[] => (load(fen)?.board() ?? []).flatMap((r) => r.flatMap((p) => (p ? [{ sq: p.square, type: p.type, side: p.color }] : [])));
const has = (fen: string, type: PieceSymbol, side?: Side): boolean => men(fen).some((p) => p.type === type && (!side || p.side === side));
/** Points this side is ahead. */
const lead = (fen: string, side: Side): number => men(fen).reduce((n, p) => n + (p.type === 'k' ? 0 : valueOf(p.type) * (p.side === side ? 1 : -1)), 0);
/** The knights and bishops that stand where the game began. */
const atHome = (fen: string, side: Side): PieceSymbol[] => men(fen).filter((p) => p.side === side && (HOME[side] as Partial<Record<Square, PieceSymbol>>)[p.sq] === p.type).map((p) => p.type);
/** How many ways to castle a side still has. */
const rights = (fen: string, side: Side): number => [...(fen.split(' ')[2] ?? '')].filter((x) => (side === 'w' ? 'KQ' : 'kq').includes(x)).length;
/** Their pawns on these files that are still in front of this square: they could stop a pawn there, or chase a piece away. */
const inFront = (fen: string, sq: Square, side: Side, files: readonly number[]): boolean => men(fen).some((p) => p.type === 'p' && p.side !== side && files.includes(file(p.sq) - file(sq)) && row(p.sq, side) > row(sq, side));

// ---------- what a move does ----------

/** What the moved piece could win now, and nothing could win before: the most valuable. */
function newTarget(m: Move): Man | null {
  const again = nullMoveFen(m.after);
  const c = again && load(again);
  if (!again || !c) return null;
  const old = new Set((load(m.before)?.moves({ verbose: true }) ?? []).filter((x) => x.captured && seeGain(m.before, moveToUci(x)) >= 1).map((x) => x.to));
  let top: Man | null = null;
  for (const x of c.moves({ square: m.to, verbose: true })) {
    if (!x.captured || old.has(x.to) || (top && valueOf(top.type) >= valueOf(x.captured))) continue;
    if (seeGain(again, moveToUci(x)) >= 1) top = { type: x.captured, sq: x.to, side: foe(m.color) };
  }
  return top;
}

/** A piece the moved piece now holds on its line, and the piece behind it, which is worth at least as much. */
function newPin(m: Move): { held: Man; behind: PieceSymbol } | null {
  const c = load(m.after);
  if (!c || !'brq'.includes(m.piece)) return null;
  for (const p of men(m.after)) {
    if (p.side === m.color || p.type === 'k' || p.type === 'p' || !c.attackers(p.sq, m.color).includes(m.to) || c.attackers(m.to, p.side).includes(p.sq)) continue;
    const pin = pinOf(m.after, p.sq);
    const behind = pin?.by === m.to ? c.get(pin.behind)!.type : null;
    if (behind && (behind === 'k' || valueOf(behind) >= valueOf(p.type))) return { held: p, behind };
  }
  return null;
}

/** Pieces of the same worth go off the board: `next` takes back on the same square. */
const trades = (m: Move, next?: Move): boolean => !!m.captured && m.captured !== 'p' && next?.to === m.to && !!next.captured && valueOf(m.piece) === valueOf(m.captured);
const tradeWords = (m: Move, your: string, their: string): string => (m.piece === m.captured ? `${NAME[m.piece]}s` : `${your} ${NAME[m.piece]} for ${their} ${NAME[m.captured!]}`);

/** Steps from the four squares in the middle. */
const toMiddle = (sq: Square): number => Math.max(3 - file(sq), file(sq) - 4, 0) + Math.max(4 - Number(sq[1]), Number(sq[1]) - 5, 0);

/** The king stands on its back row at the side, behind its own men, and can step off that row since this small pawn move. */
function wayOut(m: Move): boolean {
  const steps = (fen: string): number => {
    const c = load(fen);
    const k = c?.findPiece({ type: 'k', color: m.color })[0];
    if (!c || !k || row(k, m.color) !== 1 || /^[de]/.test(k)) return -1;
    return [-1, 0, 1].map((d) => `${String.fromCharCode(k.charCodeAt(0) + d)}${m.color === 'w' ? 2 : 7}` as Square)
      .filter((sq) => /^[a-h]/.test(sq) && c.get(sq)?.color !== m.color && !c.attackers(sq, foe(m.color)).length).length;
  };
  return m.piece === 'p' && row(m.to, m.color) === 3 && steps(m.before) === 0 && steps(m.after) > 0 && (has(m.after, 'r', foe(m.color)) || has(m.after, 'q', foe(m.color)));
}

/** `on`: the piece it is about. */
interface Fact { key: string; text: string; on?: Square }

/** What the move does, the most telling first; each text stands after "Better was knight to f6: it ". */
function factsOf(m: Move, next: Move | undefined, your: string, their: string): Fact[] {
  if (castles(m)) return [{ key: 'castles', text: `takes ${your} king out of the middle` }];
  const out: Fact[] = [];
  const add = (key: string, yes: boolean, text: () => string, on?: Square) => { if (yes) out.push({ key, text: text(), ...(on ? { on } : {}) }); };
  // a piece that takes and is taken back attacks nothing any more, and one that is taken at once holds no square
  const lost = next?.captured ? (next.isEnPassant() ? next.to[0] + next.from[1] : next.to) : null;
  const stays = lost !== m.to, aims = stays || !m.captured;
  const target = aims ? newTarget(m) : null, pin = aims ? newPin(m) : null;
  add(`attacks ${target?.sq}`, !!target, () => `attacks ${their} ${NAME[target!.type]} on ${target!.sq}`, target?.sq);
  add(`pins ${pin?.held.sq}`, !!pin, () => `pins ${their} ${NAME[pin!.held.type]} on ${pin!.held.sq} to the ${NAME[pin!.behind]}`, pin?.held.sq);
  const check = () => add('check', m.san.includes('+'), () => 'gives check');
  if (m.captured) {
    const ahead = lead(m.before, m.color) >= LEAD;
    add('trades', trades(m, next), () => `trades ${tradeWords(m, your, their)}${ahead ? ` while ${your === 'your' ? 'you' : 'they'} are ahead` : ''}`);
    check();
    return out;
  }
  if (!stays) { check(); return out; }
  const endgame = phaseOf(m.before) === 'endgame';
  if (m.piece === 'p' && !m.promotion) {
    const freed = (Object.keys(HOME[m.color]) as Square[]).find((sq) => load(m.before)?.get(sq)?.type === 'b' && reach(m.before, sq, m.color) === 0 && reach(m.after, sq, m.color) >= 2);
    add('passed', row(m.to, m.color) >= (endgame ? 4 : 5) && !inFront(m.after, m.to, m.color, [-1, 0, 1]), () => `pushes ${your} passed pawn`);
    add('middle', !endgame && /^[de][45]$/.test(m.to), () => 'puts a pawn in the middle');
    add('opens', !endgame && !!freed, () => `opens the way for ${your} bishop on ${freed}`);
    add('way out', wayOut(m), () => `gives ${your} king a way out`);
    add('space', !endgame && /^[c-f]/.test(m.to) && row(m.to, m.color) >= 4, () => 'takes space');
    check();
    return out;
  }
  const pawns = men(m.after).filter((p) => p.type === 'p');
  const bare = (sq: Square) => !pawns.some((p) => p.sq[0] === sq[0]);
  add('open file', m.piece === 'r' && bare(m.to) && !bare(m.from), () => `puts ${your} rook on the ${m.to[0]}-file, where no pawn is in its way`);
  add('to the middle', m.piece === 'k' && endgame && !has(m.after, 'q') && toMiddle(m.to) < toMiddle(m.from), () => `brings ${your} king closer to the middle`);
  add('strong square', m.piece === 'n' && !endgame && row(m.to, m.color) >= 4 && row(m.to, m.color) <= 6 && !inFront(m.after, m.to, m.color, [-1, 1])
    && !!load(m.after)?.attackers(m.to, m.color).some((sq) => pawns.some((p) => p.sq === sq)), () => `puts ${your} knight on ${m.to}, where no pawn of ${their === 'their' ? 'theirs' : 'yours'} can chase it away`);
  const d = isHome(m) ? null : quietDetail(m.before, moveToUci(m));
  add('room', d?.fact === 'worst', () => `gives ${your} least active piece, the ${NAME[m.piece]}, more room`);
  check();
  return out;
}

const bringsOut = (m: Move): boolean => isHome(m) && !m.captured;

/**
 * What a move does, in words that stand after "Better was knight to f6: " or "Their best answer is rook to c8: ". `next`:
 * what follows it in the engine's line. `than`: a move beside it, whose own facts are no difference and are left out.
 * `on`: the piece it goes for. Null: the board shows nothing worth a word.
 */
export function moveWords(m: Move, your: string, their: string, next?: Move, than?: { move: Move; next?: Move }): { text: string; on?: Square } | null {
  const same = new Set(than ? factsOf(than.move, than.next, your, their).map((x) => x.key) : []);
  const facts = factsOf(m, next, your, their).filter((x) => !same.has(x.key));
  const aim = facts.find((x) => x.on) ?? facts[0];
  const on = aim?.on ? { on: aim.on } : {};
  if (bringsOut(m) && !(than && bringsOut(than.move))) return { text: `it brings a new ${NAME[m.piece]} out${aim ? ` and ${aim.text}` : ''}`, ...on };
  return aim ? { text: `it ${aim.text}`, ...on } : null;
}

// ---------- what the played move did ----------

/** They could win the piece where it stood: it had a reason to go. */
function chased(m: Move): boolean {
  const theirs = nullMoveFen(m.before);
  return !!theirs && !!load(theirs)?.moves({ verbose: true }).some((x) => x.to === m.from && x.captured && seeGain(theirs, moveToUci(x)) >= 1);
}

const atEdge = (m: Move): boolean => m.piece === 'n' && /^[ah]/.test(m.to);
/** On how many squares a knight looks from here. */
const knightReach = (sq: Square): number => [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
  .filter(([x, y]) => file(sq) + x >= 0 && file(sq) + x < 8 && Number(sq[1]) + y >= 1 && Number(sq[1]) + y <= 8).length;

/** A pawn beside or before the king, on the king's back row, pushed to the middle of the board while they have a queen. */
function baresKing(m: Move): boolean {
  const k = load(m.after)?.findPiece({ type: 'k', color: m.color })[0];
  return m.piece === 'p' && !m.captured && !!k && row(k, m.color) === 1 && !/^[de]/.test(k) && Math.abs(file(k) - file(m.from)) <= 1
    && row(m.from, m.color) <= 3 && row(m.to, m.color) >= 4 && has(m.after, 'q', foe(m.color));
}

/** What the played move did, in one sentence: the clearest one only, and nothing the better move does as well. */
function did(m: Move, best: Move, next: { played?: Move; best?: Move }, v: Words): string | null {
  if (castles(m)) return null;
  const [had, left] = [rights(m.before, m.color), rights(m.after, m.color)];
  const keeps = castles(best) || rights(best.after, m.color) > left;
  if (m.piece === 'k' && had && keeps) return `${v.Your} king moved, so it can't castle any more.`;
  if (m.piece === 'r' && had > left && keeps) return `After this rook move ${v.your} king can't castle on that side any more.`;
  if (trades(m, next.played) && !trades(best, next.best) && lead(m.before, m.color) <= -LEAD) return `${v.Your} move traded ${tradeWords(m, v.your, v.their)} while ${v.your === 'your' ? 'you' : 'they'} were behind.`;
  if (m.captured || m.san.includes('+')) return null;
  const home = atHome(m.after, m.color);
  const waiting = `${pieceList(home)} ${home.length === 1 ? 'is' : 'are'} still at home`;
  const queenHome = m.piece === 'q' && /^d[18]$/.test(m.from);
  if (queenHome && home.length >= 3 && best.piece !== 'q') return `${v.Your} queen came out early: ${waiting}.`;
  const wakes = castles(best) || best.piece === 'p' || isHome(best);
  if ('nbq'.includes(m.piece) && !isHome(m) && !queenHome && home.length >= 2 && wakes && !chased(m)) return `${v.Your} ${NAME[m.piece]} was out already, while ${waiting}.`;
  if (atEdge(m) && !atEdge(best)) return `At the edge a knight reaches only ${COUNT[knightReach(m.to)]} squares, in the middle eight.`;
  if (baresKing(m) && !baresKing(best)) return `That pawn stood in front of ${v.your} king.`;
  if (home.length >= 3 && !isHome(m) && (castles(best) || (isHome(best) && !best.captured))) return `${v.Your} move brought no new piece out: ${waiting}.`;
  return null;
}

/** The words for the side that moved ("your" for the player) and for the other one. */
interface Words { Your: string; your: string; their: string }

/**
 * `better` stands after "Better was …: ", `played` is a sentence of its own. Null: the board shows no difference worth a
 * word. `next`: what follows each move in the engine's line (it tells a trade from a capture).
 */
export function quietWords(his: Move, best: Move, v: Words, next: { played?: Move; best?: Move } = {}): { better: string | null; played: string | null } {
  const own = moveWords(best, v.your, v.their, next.best, { move: his, next: next.played });
  const stop = next.played ? stops(best, next.played, v, next.best) : null;
  // a piece it goes for, a new piece, a safe king: that says enough. Else what it does about their answer says more, and when
  // that answer is gone altogether, also more than a pawn it attacks
  const pawn = !!own?.on && load(best.after)?.get(own.on)?.type === 'p';
  const clear = (!!own?.on && !pawn) || castles(best) || (bringsOut(best) && !bringsOut(his)) || !!own?.text.includes(' while ');
  const better = own && (clear || (pawn && !stop?.startsWith('it '))) ? own.text : stop ?? own?.text ?? null;
  return { better, played: did(his, best, next, v) };
}
