// Board vision: what a move does, worked out from the board (no AI). After every move, the player's and the opponent's, three looks:
//   attacks     everything the piece that moved attacks where it now stands, plus anything a piece behind it
//               attacks now because the move opened its line (with the pins this creates)
//   danger      every piece, of either side, that the other side can take and come out ahead, with the whole
//               trade played out (src/core/trade.ts): taking back, pieces lined up behind, pins, protectors
//               with a second job
//   protection  every piece this move left with no protector that can really take back, or gave its first one.
//               A protector pinned to its king, or to something worth more behind it, does not count.
// A king is never in danger and never protected, because a king can never be taken. When it is attacked,
// that is check, and it shows as an attack. Pawns count like every other piece. There are no other exceptions.
//
// Attacks and the first check of who protects whom run on a small board of its own (an array of 64 squares):
// it looks at many positions when it picks practice moves. Every question about a trade goes to trade.ts,
// which plays legal moves only.
import type { PieceSymbol } from 'chess.js';
import type { Color, PieceRole, VisionLook } from '../contracts/types';
import { ROLE, load, playUci, valueOf } from './board';
import { bestTake, pinOf, type Take, type TradeMove } from './trade';

type Side = 'w' | 'b';
interface Piece { t: PieceSymbol; c: Side }
type Grid = (Piece | null)[];

export type { VisionLook };
export const LOOKS: VisionLook[] = ['attacks', 'danger', 'protection'];
/** The rules of the three looks. Practice answers checked by the engine are kept with this number. */
export const VISION_VERSION = 3;

/** A piece on the board, in plain terms. */
export interface Seen { square: string; color: Color; role: PieceRole }
/** Look 1: a piece the move attacks, and the piece that attacks it. `pin`: the attacked piece cannot leave its line. */
export interface Attack extends Seen { from: string; discovered: boolean; pin?: { behind: string; king: boolean } }
/** Look 2: a piece the other side can take and come out ahead; `by` takes first; `take` is the whole trade. */
export interface Danger extends Seen {
  by: string;
  gain: number;
  /** It has a protector that can really take back (the trade still loses for its side). */
  protected: boolean;
  take: Take;
  /** It is the piece that just moved, and it took this piece on that move. */
  justTook?: PieceRole;
  /**
   * A piece that would protect it but cannot really take back: pinned (to its king, or to something worth more
   * behind it), or the king itself when another enemy piece also covers the square (`covered` is that piece).
   * `behindTaker`: that piece stands behind the first taker on the same line, so it covers the square only once
   * the first taker has taken there (the king is not pinned: it simply cannot take back).
   */
  pinnedProtector?: { square: string; behind: string; king: boolean; covered?: string; behindTaker?: boolean };
}
/** Attacked, and the other side could take it, but taking it does not win anything. Shown, never asked. */
export interface Covered extends Seen { by: string; gain: number; take: Take }
/** Look 3: protection this move gave or took away. */
export interface ProtectionChange extends Seen {
  now: 'protected' | 'unprotected';
  protector?: string;          // now protected: the piece that protects it
  /** Now protected: its protector arrived, is no longer pinned, or the move opened its line. */
  how?: 'arrived' | 'unpinned' | 'opened';
  /** Unprotected: it moved to a square with no protector (went), its protector moved away, was blocked, was taken, or is now pinned. */
  lostTo?: 'went' | 'moved' | 'blocked' | 'taken' | 'pinned';
  /** lostTo 'pinned': the protector, the piece that pins it and what stands behind it (`covered`: see Danger). */
  pin?: { protector: string; by: string; behind: string; king: boolean; covered?: string; behindTaker?: boolean };
}

export interface Picture {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  mover: Color;
  moved: { from: string; to: string; role: PieceRole };
  /** What the move took, if anything. */
  took?: PieceRole;
  check: boolean;
  attacks: Attack[];
  danger: Danger[];
  covered: Covered[];
  protection: ProtectionChange[];
}

// ---------- the small board ----------

const FILES = 'abcdefgh';
const nameOf = (i: number): string => FILES[i & 7] + String((i >> 3) + 1);
const indexOf = (s: string): number => FILES.indexOf(s[0]) + (Number(s[1]) - 1) * 8;
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const colorOf = (s: Side): Color => (s === 'w' ? 'white' : 'black');
const worth = (t: PieceSymbol): number => valueOf(t);

function gridOf(fen: string): Grid {
  const g: Grid = new Array<Piece | null>(64).fill(null);
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
        continue;
      }
      const t = ch.toLowerCase() as PieceSymbol;
      if (f < 8) g[(7 - r) * 8 + f] = { t, c: ch === t ? 'b' : 'w' };
      f++;
    }
  }
  return g;
}

/** Does the piece on `from` attack square `to`, whatever stands there? */
function hits(g: Grid, from: number, to: number): boolean {
  const p = g[from];
  if (!p || from === to) return false;
  const df = (to & 7) - (from & 7);
  const dr = (to >> 3) - (from >> 3);
  const af = Math.abs(df);
  const ar = Math.abs(dr);
  switch (p.t) {
    case 'p':
      return af === 1 && dr === (p.c === 'w' ? 1 : -1);
    case 'n':
      return (af === 1 && ar === 2) || (af === 2 && ar === 1);
    case 'k':
      return Math.max(af, ar) === 1;
    default: {
      const straight = df === 0 || dr === 0;
      const diagonal = af === ar;
      if (p.t === 'r' && !straight) return false;
      if (p.t === 'b' && !diagonal) return false;
      if (p.t === 'q' && !straight && !diagonal) return false;
      const step = Math.sign(df) + Math.sign(dr) * 8;
      for (let k = from + step; k !== to; k += step) if (g[k]) return false;
      return true;
    }
  }
}

/** The pieces of `side` that attack square `to`, in board order. */
function attackersOf(g: Grid, to: number, side: Side): number[] {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) {
    const p = g[i];
    if (p && p.c === side && hits(g, i, to)) out.push(i);
  }
  return out;
}

function isAttacked(g: Grid, to: number, side: Side): boolean {
  for (let i = 0; i < 64; i++) {
    const p = g[i];
    if (p && p.c === side && hits(g, i, to)) return true;
  }
  return false;
}

const kingOf = (g: Grid, side: Side): number => g.findIndex((p) => !!p && p.t === 'k' && p.c === side);

/**
 * Could the piece on `from` go to `to`, taking what stands there, without opening a new line onto its own king?
 * A check already on the board does not count: a piece does not stop protecting the others just because its
 * king is in check for one move. `gone` is a square emptied first: the enemy piece that took on `to` came from there.
 */
function notPinnedToKing(g: Grid, from: number, to: number, gone = -1): boolean {
  const p = g[from];
  if (!p) return false;
  const enemy = other(p.c);
  const was = { from: g[from], to: g[to], gone: gone >= 0 ? g[gone] : null };
  if (gone >= 0) g[gone] = null;
  const king = p.t === 'k' ? -1 : kingOf(g, p.c);
  const checkers = king >= 0 ? new Set(attackersOf(g, king, enemy)) : null;
  g[to] = p;
  g[from] = null;
  let ok: boolean;
  if (p.t === 'k') ok = !isAttacked(g, to, enemy);
  else if (king < 0 || !checkers) ok = true;
  else ok = attackersOf(g, king, enemy).every((a) => checkers.has(a));
  g[from] = was.from;
  g[to] = was.to;
  if (gone >= 0) g[gone] = was.gone;
  return ok;
}

/** The cheapest enemy piece that could take on `sq` without opening a line onto its own king, or -1. */
function cheapestTaker(g: Grid, sq: number, side: Side): number {
  const list = attackersOf(g, sq, side).sort((a, b) => worth(g[a]!.t) - worth(g[b]!.t));
  for (const f of list) if (notPinnedToKing(g, f, sq)) return f;
  return -1;
}

/**
 * The pieces that really protect the piece on `sq`: they attack its square, could take back without opening a
 * line onto their king, and are not pinned to something worth more behind them (if they took back, the other
 * side would win that). A king has none. Each comes with the pin that stops it, when one does.
 */
type PinInfo = { behind: string; by: string; king: boolean; covered?: string; behindTaker?: boolean } | null;

/** Does the straight line from `a` to `b` pass over square `mid` (strictly between them)? */
function between(a: number, b: number, mid: number): boolean {
  const df = (b & 7) - (a & 7);
  const dr = (b >> 3) - (a >> 3);
  if (!(df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr))) return false;
  const step = Math.sign(df) + Math.sign(dr) * 8;
  for (let k = a + step; k !== b; k += step) if (k === mid) return true;
  return false;
}

/**
 * Why the king on `king` cannot take back on `sq` once the enemy piece on `gone` has taken there: the enemy piece
 * that would then cover the square. First one that covers it already; else one that only covers it once the first
 * taker has left its square (it stands behind it on the same line: `behindTaker`). The king is lifted too, so a
 * line through the king's own square counts as well.
 */
function kingCover(g: Grid, sq: number, king: number, gone: number): { square: number; behindTaker: boolean } | undefined {
  const enemy = g[king]!.c === 'w' ? 'b' : 'w';
  const now = attackersOf(g, sq, enemy).find((a) => a !== gone);
  if (now !== undefined) return { square: now, behindTaker: false };
  const was = { gone: gone >= 0 ? g[gone] : null, king: g[king] };
  if (gone >= 0) g[gone] = null;
  g[king] = null;
  const opened = attackersOf(g, sq, enemy).find((a) => a !== gone);
  if (gone >= 0) g[gone] = was.gone;
  g[king] = was.king;
  if (opened === undefined) return undefined;
  return { square: opened, behindTaker: gone >= 0 && between(opened, sq, gone) };
}

function protectorsOf(fen: string, g: Grid, sq: number): { square: number; pin: PinInfo }[] {
  const mine = g[sq];
  if (!mine || mine.t === 'k') return [];
  const gone = cheapestTaker(g, sq, other(mine.c));
  const out: { square: number; pin: PinInfo }[] = [];
  for (const f of attackersOf(g, sq, mine.c)) {
    if (!notPinnedToKing(g, f, sq, gone)) {
      if (g[f]!.t === 'k') {
        // the king cannot take back into check: another enemy piece covers the square, now or once the
        // first taker has left (a piece lined up behind it)
        const cover = kingCover(g, sq, f, gone);
        const pin: PinInfo = { behind: nameOf(f), by: '', king: true, covered: cover ? nameOf(cover.square) : undefined };
        if (cover?.behindTaker) {
          pin.behindTaker = true;
          pin.by = nameOf(gone);
        }
        out.push({ square: f, pin });
      } else {
        out.push({ square: f, pin: { behind: nameOf(kingOf(g, mine.c)), by: '', king: true } });
      }
      continue;
    }
    out.push({ square: f, pin: g[f]!.t === 'k' ? null : pinOf(fen, nameOf(f), nameOf(sq)) });
  }
  return out;
}

const working = (list: { square: number; pin: PinInfo }[]) => list.filter((p) => !p.pin).map((p) => p.square);

// ---------- the picture of a move ----------

const seenAt = (g: Grid, i: number): Seen => ({ square: nameOf(i), color: colorOf(g[i]!.c), role: ROLE[g[i]!.t] });

/** Danger and covered pieces of a position, both sides: what the other side could take, and what that gives. */
function trades(fen: string, g: Grid, justMoved?: { square: number; took?: PieceSymbol }): { danger: Danger[]; covered: Covered[] } {
  const danger: Danger[] = [];
  const covered: Covered[] = [];
  for (let i = 0; i < 64; i++) {
    const p = g[i];
    if (!p || p.t === 'k') continue;
    const enemy = other(p.c);
    if (!isAttacked(g, i, enemy)) continue;
    const take = bestTake(fen, nameOf(i), enemy);
    if (!take) continue; // attacked, but nothing can legally take it
    const by = take.line[0].from;
    if (take.gain >= 1) {
      const prot = protectorsOf(fen, g, i);
      const d: Danger = { ...seenAt(g, i), by, gain: take.gain, protected: working(prot).length > 0, take };
      if (justMoved && justMoved.square === i && justMoved.took) d.justTook = ROLE[justMoved.took];
      const pinned = prot.find((x) => x.pin);
      if (pinned) {
        d.pinnedProtector = { square: nameOf(pinned.square), behind: pinned.pin!.behind, king: pinned.pin!.king, covered: pinned.pin!.covered };
        if (pinned.pin!.behindTaker) d.pinnedProtector.behindTaker = true;
      }
      danger.push(d);
    } else {
      covered.push({ ...seenAt(g, i), by, gain: take.gain, take });
    }
  }
  return { danger, covered };
}

/** Everything the three looks see after one move. Null when the move is not legal. */
export function pictureOf(fenBefore: string, uci: string): Picture | null {
  const chess = load(fenBefore);
  if (!chess) return null;
  const m = playUci(chess, uci);
  if (!m) return null;
  const fenAfter = chess.fen();
  const before = gridOf(fenBefore);
  const after = gridOf(fenAfter);
  const me = m.color as Side;
  const them = other(me);

  // where the move put pieces (new square -> old square): the piece that moved, and the rook when castling
  const landed = new Map<number, number>([[indexOf(m.to), indexOf(m.from)]]);
  const back = me === 'w' ? '1' : '8';
  if (m.flags.includes('k')) landed.set(indexOf('f' + back), indexOf('h' + back));
  if (m.flags.includes('q')) landed.set(indexOf('d' + back), indexOf('a' + back));
  const movedFrom = new Set(landed.values());

  // 1. what the move attacks, and the pins that makes
  const attacks: Attack[] = [];
  for (let i = 0; i < 64; i++) {
    const p = after[i];
    if (!p || p.c !== them) continue;
    const now = attackersOf(after, i, me);
    const direct = now.find((f) => landed.has(f));
    let a: Attack | null = null;
    if (direct !== undefined) a = { ...seenAt(after, i), from: nameOf(direct), discovered: false };
    else {
      const was = new Set(attackersOf(before, i, me));
      const opened = now.find((f) => !was.has(f));
      if (opened !== undefined) a = { ...seenAt(after, i), from: nameOf(opened), discovered: true };
    }
    if (!a) continue;
    // a pin it makes, unless the pinned piece can simply take the piece that pins it
    if (p.t !== 'k' && 'brq'.includes(after[indexOf(a.from)]!.t) && !hits(after, i, indexOf(a.from))) {
      const pin = pinOf(fenAfter, a.square);
      if (pin && pin.by === a.from) a.pin = { behind: pin.behind, king: pin.king };
    }
    attacks.push(a);
  }

  // 2. what is in danger now, both sides; and what is attacked but safe
  const { danger, covered } = trades(fenAfter, after, { square: indexOf(m.to), took: m.captured as PieceSymbol | undefined });

  // 3. protection the move gave or took away, both sides
  const protection: ProtectionChange[] = [];
  const takenSquare = m.captured ? indexOf(m.flags.includes('e') ? m.to[0] + m.from[1] : m.to) : -1;
  for (let i = 0; i < 64; i++) {
    const p = after[i];
    if (!p || p.t === 'k') continue;
    const from = landed.get(i) ?? i;
    if (!landed.has(i)) {
      const q = before[i];
      if (!q || q.t !== p.t || q.c !== p.c) continue;
    }
    const wasAll = protectorsOf(fenBefore, before, from);
    const nowAll = protectorsOf(fenAfter, after, i);
    const was = working(wasAll);
    const now = working(nowAll);
    if (!was.length && now.length) {
      const arrived = now.find((f) => landed.has(f));
      const unpinned = now.find((f) => wasAll.some((w) => w.square === f && w.pin));
      const change: ProtectionChange = { ...seenAt(after, i), now: 'protected', protector: nameOf(arrived ?? unpinned ?? now[0]) };
      change.how = arrived !== undefined ? 'arrived' : unpinned !== undefined ? 'unpinned' : 'opened';
      protection.push(change);
    } else if (was.length && !now.length) {
      const change: ProtectionChange = { ...seenAt(after, i), now: 'unprotected', lostTo: 'blocked' };
      const pinned = nowAll.find((x) => x.pin && was.includes(x.square));
      if (landed.has(i)) change.lostTo = 'went';
      else if (was.some((f) => movedFrom.has(f))) change.lostTo = 'moved';
      else if (was.includes(takenSquare)) change.lostTo = 'taken';
      else if (pinned) {
        change.lostTo = 'pinned';
        change.pin = { protector: nameOf(pinned.square), by: pinned.pin!.by, behind: pinned.pin!.behind, king: pinned.pin!.king, covered: pinned.pin!.covered };
        if (pinned.pin!.behindTaker) change.pin.behindTaker = true;
      }
      protection.push(change);
    }
  }

  const picture: Picture = {
    fenBefore, fenAfter, uci, san: m.san, mover: colorOf(me),
    moved: { from: m.from, to: m.to, role: ROLE[(m.promotion ?? m.piece) as PieceSymbol] },
    check: chess.inCheck(),
    attacks, danger, covered, protection,
  };
  if (m.captured) picture.took = ROLE[m.captured as PieceSymbol];
  return picture;
}

/** The pieces that really protect a piece (none for a king): they could take back without losing more. */
export function protectorsOn(fen: string, square: string): string[] {
  return working(protectorsOf(fen, gridOf(fen), indexOf(square))).map(nameOf);
}

/** Every piece in danger in a position, both sides, without a move: what the other side can take and come out ahead. */
export function dangerOn(fen: string): Danger[] {
  return trades(fen, gridOf(fen)).danger;
}

/** The squares that answer one look. */
export function answerOf(p: Picture, look: VisionLook): string[] {
  const list = look === 'attacks' ? p.attacks : look === 'danger' ? p.danger : p.protection;
  return list.map((x) => x.square).sort();
}

// ---------- plain words ----------

export interface PictureLine { look: VisionLook; square: string; text: string; tone: 'attack' | 'danger' | 'covered' | 'protected' | 'unprotected' }

const ROLE_WORD: Record<PieceRole, string> = {
  pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king',
};
const LETTER_ROLE: Record<string, PieceRole> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUE: Record<PieceRole, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "your knight on f3" or "their bishop on g5", seen from `viewer`. */
export function pieceName(x: { square: string; color: Color; role: PieceRole }, viewer: Color): string {
  return `${x.color === viewer ? 'your' : 'their'} ${ROLE_WORD[x.role]} on ${x.square}`;
}

/** The piece standing on a square of a position, in words. */
export function nameOn(fen: string, square: string, viewer: Color): string {
  const g = gridOf(fen);
  const p = g[indexOf(square)];
  if (!p) return square;
  return pieceName({ square, color: colorOf(p.c), role: ROLE[p.t] }, viewer);
}

const whose = (c: Side, viewer: Color) => (colorOf(c) === viewer ? 'your' : 'their');

/**
 * Why a king cannot take back on `square` when the piece on `behind` stands behind the first taker:
 * "because their queen on b6 stands behind their rook on b5: once the rook takes on b2, the queen covers b2".
 * The first taker is the first piece on the line from `behind` to `square`.
 */
function behindTakerWords(fen: string, behind: string, square: string, viewer: Color): string {
  const g = gridOf(fen);
  const from = indexOf(behind);
  const to = indexOf(square);
  const df = (to & 7) - (from & 7);
  const dr = (to >> 3) - (from >> 3);
  const step = Math.sign(df) + Math.sign(dr) * 8;
  let front = -1;
  for (let k = from + step; k !== to && k >= 0 && k < 64; k += step) {
    if (g[k]) {
      front = k;
      break;
    }
  }
  const back = g[from];
  if (front < 0 || !back) return `because ${nameOn(fen, behind, viewer)} covers ${square} once the first piece has taken there`;
  return `because ${nameOn(fen, behind, viewer)} stands behind ${nameOn(fen, nameOf(front), viewer)}: once the ${ROLE_WORD[ROLE[g[front]!.t]]} takes on ${square}, the ${ROLE_WORD[ROLE[back.t]]} covers ${square}`;
}

/** One move of a trade in words: "your bishop on g4 takes their queen on d1". */
function moveWords(m: TradeMove, viewer: Color): string {
  const piece = `${whose(m.color, viewer)} ${ROLE_WORD[LETTER_ROLE[m.piece]]} on ${m.from}`;
  if (!m.captured) return `${piece} goes to ${m.to}`;
  const victim = `${whose(m.color === 'w' ? 'b' : 'w', viewer)} ${ROLE_WORD[LETTER_ROLE[m.captured]]}`;
  return `${piece} takes ${victim}${m.takenOn && m.takenOn !== m.from ? ` on ${m.takenOn}` : ''}`;
}

/** "a pawn", "a queen and a pawn", "two pawns". */
function piecesWords(roles: PieceRole[]): string {
  const counts = new Map<PieceRole, number>();
  for (const r of roles.sort((a, b) => VALUE[b] - VALUE[a])) counts.set(r, (counts.get(r) ?? 0) + 1);
  const parts = [...counts].map(([r, n]) => (n === 1 ? `a ${ROLE_WORD[r]}` : `${n === 2 ? 'two' : n} ${ROLE_WORD[r]}s`));
  return parts.length <= 1 ? parts[0] ?? 'nothing' : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** What one side ends up with after a trade line, in words, for the side `who` that started it. */
function tally(line: TradeMove[], taker: Side, viewer: Color): string {
  const won: PieceRole[] = [];
  const lost: PieceRole[] = [];
  for (const m of line) {
    if (!m.captured) continue;
    (m.color === taker ? won : lost).push(LETTER_ROLE[m.captured]);
  }
  const net = won.reduce((s, r) => s + VALUE[r], 0) - lost.reduce((s, r) => s + VALUE[r], 0);
  const subject = colorOf(taker) === viewer ? 'you' : 'they';
  if (!lost.length) return `${subject} win ${piecesWords(won)}`;
  if (net > 0) return `${subject} win ${piecesWords(won)} for ${piecesWords(lost)}`;
  if (net === 0) return `it is an even trade: ${piecesWords(won)} for ${piecesWords(lost)}`;
  return `${subject} lose ${piecesWords(lost)} for ${piecesWords(won)}`;
}

/** The way of taking back that is best for the side that owns the piece (the trade still goes wrong for it). */
function bestReply(d: Danger) {
  return [...d.take.replies].sort((a, b) => a.gain - b.gain)[0];
}

/** The move that punishes taking back (drawn on the board), or null when nothing does. */
export function punishOf(d: Danger): TradeMove | null {
  return bestReply(d)?.line[2] ?? null;
}

/** The sentence for a piece in danger (look 2), with the whole trade, seen from `viewer`. */
export function dangerSentence(d: Danger, fenAfter: string, viewer: Color): string {
  return dangerWords(d, { fenAfter }, viewer);
}

function dangerWords(d: Danger, p: { fenAfter: string }, viewer: Color): string {
  const taker = nameOn(p.fenAfter, d.by, viewer);
  const head = up(pieceName(d, viewer));
  let text: string;
  const r = d.take.replies.length ? bestReply(d) : null;
  if (!r) {
    const pin = d.pinnedProtector;
    if (pin && pin.covered && pin.behindTaker) {
      const king = nameOn(p.fenAfter, pin.square, viewer);
      text = `${head} is in danger: only ${king} protects it, but the king cannot take back, ${behindTakerWords(p.fenAfter, pin.covered, d.square, viewer)}. So ${taker} can take it for free.`;
    } else if (pin && pin.covered) {
      const king = nameOn(p.fenAfter, pin.square, viewer);
      text = `${head} is in danger: only ${king} protects it, and the king cannot take back there, because ${nameOn(p.fenAfter, pin.covered, viewer)} also covers ${d.square}. So ${taker} can take it for free.`;
    } else if (pin && pin.behind === pin.square) {
      // the king itself, and no enemy piece named: never "pinned to" itself
      text = `${head} is in danger: only ${nameOn(p.fenAfter, pin.square, viewer)} protects it, and the king cannot take back there, so ${taker} can take it for free.`;
    } else if (pin) {
      const prot = nameOn(p.fenAfter, pin.square, viewer);
      text = `${head} is in danger: ${prot} protects it, but it is pinned to ${nameOn(p.fenAfter, pin.behind, viewer)}, so ${taker} can take it for free.`;
    } else {
      text = `${head} is in danger: it has no protector, so ${taker} can take it for free.`;
    }
  } else {
    const replier = moveWords(r.move, viewer).replace(/ takes .*/, '');
    const after = r.line.slice(2);
    text = after.length
      ? `${head} is in danger: ${taker} can take it. If ${replier} takes back, ${moveWords(after[0], viewer)}. So ${tally(d.take.line, d.take.line[0].color, viewer)}.`
      : `${head} is in danger: ${taker} can take it, and even if ${replier} takes back, ${tally(r.line, r.line[0].color, viewer)}.`;
  }
  if (d.justTook) {
    const mine = d.color === viewer;
    const owner = mine ? 'you' : 'they';
    const takerWord = mine ? 'they' : 'you';
    const took = `${mine ? 'their' : 'your'} ${ROLE_WORD[d.justTook]}`;
    if (VALUE[d.justTook] === VALUE[d.role]) text += ` It just took ${took}, so if ${takerWord} take it, it is an even trade.`;
    else if (VALUE[d.justTook] > VALUE[d.role]) text += ` It just took ${took}, so even if ${takerWord} take it, ${owner} come out ahead.`;
    else text += ` It just took ${took}, so if ${takerWord} take it, ${owner} lose a ${ROLE_WORD[d.role]} for ${took.replace(/^(your|their) /, 'a ')}.`;
  }
  return text;
}

/** Why an attacked piece is not in danger, as the end of a sentence: "it is attacked by ..., but taking it ...". */
export function coveredTail(c: Covered, p: { fenAfter: string }, viewer: Color): string {
  const taker = nameOn(p.fenAfter, c.by, viewer);
  const result = tally(c.take.line, c.take.line[0].color, viewer);
  if (c.gain === 0) return `it is attacked by ${taker}, but taking it is only a trade: ${result.replace(/^it is an even trade: /, '')}.`;
  const reply = c.take.line[1];
  return `it is attacked by ${taker}, but taking it does not pay: ${reply ? `${moveWords(reply, viewer)}, and ` : ''}${result}.`;
}

function coveredText(c: Covered, p: { fenAfter: string }, viewer: Color): string {
  return `${up(pieceName(c, viewer))} is ${coveredTail(c, p, viewer).replace(/^it is /, '')}`;
}

/** One plain sentence for every thing the three looks see, in look order. */
export function pictureWords(p: Picture, viewer: Color): PictureLine[] {
  const out: PictureLine[] = [];
  const moved = ROLE_WORD[p.moved.role];
  for (const a of p.attacks) {
    const by = up(nameOn(p.fenAfter, a.from, viewer));
    const opened = a.discovered ? ` The ${moved} moved out of its way.` : '';
    let text = a.role === 'king' ? `${by} gives check.${opened}` : `${by} attacks ${pieceName(a, viewer)}.${opened}`;
    if (a.pin) {
      const piece = ROLE_WORD[a.role];
      const behind = nameOn(p.fenAfter, a.pin.behind, viewer);
      text += a.pin.king
        ? ` The ${piece} is pinned to ${behind}, so it cannot move.`
        : ` The ${piece} is pinned: if it moves, ${nameOn(p.fenAfter, a.from, viewer)} takes ${behind}.`;
    }
    out.push({ look: 'attacks', square: a.square, text, tone: 'attack' });
  }
  for (const d of p.danger) out.push({ look: 'danger', square: d.square, text: dangerWords(d, p, viewer), tone: 'danger' });
  for (const c of p.protection) {
    let text: string;
    const head = up(pieceName(c, viewer));
    if (c.now === 'protected') {
      const by = nameOn(p.fenAfter, c.protector!, viewer);
      text = c.how === 'unpinned' ? `${head} is protected again: ${by} is no longer pinned.`
        : c.how === 'opened' ? `${head} is now protected by ${by}: the move opened its line.`
          : `${head} is now protected by ${by}.`;
    } else if (c.lostTo === 'pinned' && c.pin) {
      const prot = nameOn(p.fenAfter, c.pin.protector, viewer);
      const behind = nameOn(p.fenAfter, c.pin.behind, viewer);
      text = c.pin.covered && c.pin.behindTaker
        ? `${head} lost its protector: ${prot} cannot take back, ${behindTakerWords(p.fenAfter, c.pin.covered, c.square, viewer)}.`
        : c.pin.covered
        ? `${head} lost its protector: ${prot} cannot take back there, because ${nameOn(p.fenAfter, c.pin.covered, viewer)} also covers ${c.square}.`
        : c.pin.king && c.pin.behind === c.pin.protector
          ? `${head} lost its protector: ${prot} cannot take back there.`
        : c.pin.king
          ? `${head} lost its protector: ${prot} is pinned to ${behind}, so it cannot take back.`
          : `${head} lost its protector: ${prot} is pinned. If it took back, ${nameOn(p.fenAfter, c.pin.by, viewer)} would take ${behind}.`;
    } else {
      const why = c.lostTo === 'went' ? ' where it stands now'
        : c.lostTo === 'moved' ? `: the ${moved} that protected it moved away`
          : c.lostTo === 'taken' ? ': its protector was taken' : ': the move blocked its protector';
      text = `${head} has no protector${why}.`;
    }
    out.push({ look: 'protection', square: c.square, text, tone: c.now === 'protected' ? 'protected' : 'unprotected' });
  }
  return out;
}

/** The attacked-but-safe pieces, in words: shown in the full picture, never asked. */
export function coveredWords(p: Picture, viewer: Color): PictureLine[] {
  return p.covered.map((c) => ({ look: 'danger' as const, square: c.square, tone: 'covered' as const, text: coveredText(c, p, viewer) }));
}
