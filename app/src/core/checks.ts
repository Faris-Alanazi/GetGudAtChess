// The questions before every move (Threat?, Chance?, and the Safe? line inside every step): the player's move-by-move routine. Pure board maths, no engine and no AI.
//   1 Threat?  what does their move attack?            (kind their_move)
//   2 Chance?  can I give check, take a piece, or attack one?   (kind forcing)
//   3 Safe?    after my move, what can they take or check?      (kind my_move_safe)
//   and in all three: loose pieces, pieces with no protector    (kind loose_pieces)
import type { Chess, PieceSymbol, Square } from 'chess.js';
import type { CheckKind, Color, GameAnalysis, GameRecord, MoveRecord, PieceRole } from '../contracts/types';
import { sanToWords } from '../coach/protocol';
import { ROLE, load, mateInOneMoves, playUci, uciToSan, valueOf, winningCaptures } from './board';

type Side = 'w' | 'b';
interface Placed { square: Square; color: Side; type: PieceSymbol }

const colorOf = (c: Side): Color => (c === 'w' ? 'white' : 'black');
const otherSide = (c: Side): Side => (c === 'w' ? 'b' : 'w');

function pieces(chess: Chess): Placed[] {
  const out: Placed[] = [];
  for (const row of chess.board()) for (const p of row) if (p) out.push({ square: p.square, color: p.color, type: p.type });
  return out;
}

/** Pieces other than kings and pawns that no piece of their own side defends. */
export function loosePieces(fen: string): { square: string; color: Color; role: PieceRole }[] {
  const chess = load(fen);
  if (!chess) return [];
  return pieces(chess)
    .filter((p) => p.type !== 'k' && p.type !== 'p' && chess.attackers(p.square, p.color).length === 0)
    .map((p) => ({ square: p.square, color: colorOf(p.color), role: ROLE[p.type] }));
}

/** The pieces of its own side that protect the piece on a square: each of them could take back there. */
export function protectorsOf(fen: string, square: string): string[] {
  const chess = load(fen);
  const p = chess?.get(square as Square);
  if (!chess || !p) return [];
  return chess.attackers(square as Square, p.color).slice().sort();
}

/** True when this piece cannot leave its place without putting its own king in check. */
function pinnedToKing(chess: Chess, square: Square): boolean {
  const p = chess.get(square);
  if (!p || p.type === 'k') return false;
  const king = pieces(chess).find((x) => x.type === 'k' && x.color === p.color);
  if (!king) return false;
  const enemy = otherSide(p.color);
  if (chess.isAttacked(king.square, enemy)) return false;
  const without = load(chess.fen());
  if (!without) return false;
  without.remove(square);
  return without.isAttacked(king.square, enemy);
}

/**
 * A position where "is it protected?" can be argued: some piece's only protectors are pinned to their king,
 * so they could not really take back. Such positions are never asked in a drill.
 */
export function protectionIsArguable(fen: string): boolean {
  const chess = load(fen);
  if (!chess) return true;
  for (const p of pieces(chess)) {
    if (p.type === 'k' || p.type === 'p') continue;
    const guards = chess.attackers(p.square, p.color);
    if (guards.length > 0 && guards.every((g) => pinnedToKing(chess, g))) return true;
  }
  return false;
}

/** Squares a move lands a piece on: the moved piece, plus the rook when castling. */
function landed(m: { to: string; color: Side; flags: string }): Set<string> {
  const s = new Set([m.to]);
  const rank = m.color === 'w' ? '1' : '8';
  if (m.flags.includes('k')) s.add('f' + rank);
  if (m.flags.includes('q')) s.add('d' + rank);
  return s;
}

/**
 * Enemy pieces (not pawns) the moved piece now attacks, plus pieces attacked along a line the move opened.
 * Each comes with the piece that attacks it.
 */
export function attacksByMove(fenBefore: string, uci: string): { target: string; from: string }[] {
  const before = load(fenBefore);
  const after = load(fenBefore);
  if (!before || !after) return [];
  const m = playUci(after, uci);
  if (!m) return [];
  const me = m.color;
  const moved = landed(m);
  const out: { target: string; from: string }[] = [];
  for (const p of pieces(after)) {
    if (p.color === me || p.type === 'p') continue;
    const now = after.attackers(p.square, me);
    const direct = now.find((s) => moved.has(s));
    if (direct) {
      out.push({ target: p.square, from: direct });
      continue;
    }
    const was = new Set<string>(before.attackers(p.square, me));
    const opened = now.find((s) => !was.has(s));
    if (opened) out.push({ target: p.square, from: opened });
  }
  return out.sort((a, b) => a.target.localeCompare(b.target));
}

/** The squares only: see attacksByMove. */
export function attackedByMove(fenBefore: string, uci: string): string[] {
  return attacksByMove(fenBefore, uci).map((a) => a.target);
}

/** Own pieces (not kings or pawns) that were defended before the move and have no defender after it. */
export function stoppedGuarding(fenBefore: string, uci: string): string[] {
  const before = load(fenBefore);
  const after = load(fenBefore);
  if (!before || !after) return [];
  const m = playUci(after, uci);
  if (!m) return [];
  const me = m.color;
  const moved = landed(m);
  const out: string[] = [];
  for (const p of pieces(after)) {
    if (p.color !== me || p.type === 'k' || p.type === 'p' || moved.has(p.square)) continue;
    if (before.attackers(p.square, me).length >= 1 && after.attackers(p.square, me).length === 0) out.push(p.square);
  }
  return out.sort();
}

export interface MoveDanger {
  kind: 'mate' | 'capture';
  uci: string;                 // the opponent's reply
  san: string;
  square?: string;             // the square of the piece the opponent can win
  role?: PieceRole;
  gain: number;                // pawns the opponent comes out ahead (mate counts as 100)
}

/** What the opponent can do after this move: a mate in one, or a capture that wins 2 pawns or more. Null when safe. */
export function moveDanger(fen: string, uci: string): MoveDanger | null {
  const chess = load(fen);
  if (!chess) return null;
  const m = playUci(chess, uci);
  if (!m) return null;
  if (chess.isGameOver()) return null;
  const after = chess.fen();
  const mates = mateInOneMoves(after);
  if (mates.length) return { kind: 'mate', uci: mates[0], san: uciToSan(after, mates[0]) ?? mates[0], gain: 100 };
  let mine = m.captured ? valueOf(m.captured) : 0;
  if (m.promotion) mine += valueOf(m.promotion) - 1;
  const caps = winningCaptures(after)
    .map((c) => ({ ...c, net: c.gain - mine }))
    .filter((c) => c.net >= 2)
    .sort((a, b) => b.net - a.net);
  if (!caps.length) return null;
  const best = caps[0];
  const sq = best.uci.slice(2, 4) as Square;
  const target = chess.get(sq);
  return {
    kind: 'capture',
    uci: best.uci,
    san: uciToSan(after, best.uci) ?? best.uci,
    square: sq,
    role: target ? ROLE[target.type] : undefined,
    gain: best.net,
  };
}

/** False when, after the move, the opponent has a capture that wins material (2 pawns or more) or a mate in one. */
export function isMoveSafe(fen: string, uci: string): boolean {
  return moveDanger(fen, uci) === null;
}

/** The side to move's captures that win material (2 pawns or more) and mates in one, as uci. Mates first. */
export function forcingWins(fen: string): string[] {
  const out = mateInOneMoves(fen);
  for (const c of winningCaptures(fen).sort((a, b) => b.gain - a.gain)) if (c.gain >= 2 && !out.includes(c.uci)) out.push(c.uci);
  return out;
}

/**
 * The piece the opponent won (the first move of the opponent's punishing line captures it) was already
 * standing unprotected before the player's move, and the player did not just move it there.
 */
export function wasLooseBefore(fenBefore: string, playedUci: string, replyUci: string): boolean {
  const chess = load(fenBefore);
  if (!chess) return false;
  const sq = replyUci.slice(2, 4);
  if (playedUci.slice(2, 4) === sq || playedUci.slice(0, 2) === sq) return false;
  const p = chess.get(sq as Square);
  if (!p || p.type === 'k' || p.type === 'p') return false;
  const mover = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  if (p.color !== mover) return false;
  const after = load(fenBefore)!;
  const m = playUci(after, playedUci);
  if (!m) return false;
  const reply = playUci(after, replyUci);
  if (!reply || !reply.captured) return false;
  return chess.attackers(sq as Square, mover).length === 0;
}

// ---------- plain words ----------

const ROLE_WORD: Record<PieceRole, string> = {
  pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king',
};

function nameAt(chess: Chess, sq: string, viewer: Color): string {
  const p = chess.get(sq as Square);
  if (!p) return sq;
  return `${colorOf(p.color) === viewer ? 'your' : 'their'} ${ROLE_WORD[ROLE[p.type]]} on ${sq}`;
}

function joinAnd(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/** One plain sentence on why a move is not safe, or null when it is safe. */
export function unsafeReason(fen: string, uci: string): string | null {
  const d = moveDanger(fen, uci);
  if (!d) return null;
  const san = uciToSan(fen, uci) ?? uci;
  if (d.kind === 'mate') return `After ${san}, they have checkmate with ${d.san}.`;
  return `After ${san}, they can take your ${d.role ? ROLE_WORD[d.role] : 'piece'} on ${d.square} with ${d.san} and come out ahead.`;
}

/** The same sentence in words, for the player's screens: "After knight to e4, they have checkmate: rook to a1, checkmate." */
export function unsafeReasonWords(fen: string, uci: string): string | null {
  const d = moveDanger(fen, uci);
  if (!d) return null;
  const san = uciToSan(fen, uci) ?? uci;
  if (d.kind === 'mate') return `After ${sanToWords(san)}, they have checkmate: ${sanToWords(d.san)}.`;
  return `After ${sanToWords(san)}, they can win your ${d.role ? ROLE_WORD[d.role] : 'piece'} on ${d.square}: ${sanToWords(d.san)}.`;
}

// ---------- drills from the player's own games ----------

export interface CheckDrill {
  id: string;                    // `${kind}:${gameId}:${ply}`
  kind: CheckKind;
  fen: string;                   // the position shown
  orientation: Color;            // the player's colour in that game
  move?: { uci: string; san: string };  // their last move (their_move) or the move the player wants to play (my_move_safe)
  squares?: string[];            // their_move, loose_pieces: the squares to tap
  attacks?: { target: string; from: string }[];  // their_move: which of their pieces attacks each of those squares
  safe?: boolean;                // my_move_safe
  moves?: string[];              // forcing: winning moves (uci); empty means "Nothing"
  explain: string;               // one plain sentence
  gameId: string;
  ply: number;
}

export type CheckResponse =
  | { squares: string[] }
  | { safe: boolean }
  | { move: string | null };     // null = "Nothing"

/** Is this response right for the drill? */
export function checkAnswer(d: CheckDrill, r: CheckResponse): boolean {
  if ('squares' in r) {
    const want = [...(d.squares ?? [])].sort().join(',');
    return [...new Set(r.squares)].sort().join(',') === want;
  }
  if ('safe' in r) return r.safe === d.safe;
  const ok = d.moves ?? [];
  if (r.move === null) return ok.length === 0;
  return ok.includes(r.move);
}

/** Does the piece on this square count in a tap question? Pawns never do; kings do not for loose pieces. */
export type TapCounts = 'yes' | 'pawn' | 'king' | 'empty' | 'theirs';
export function tapCounts(d: Pick<CheckDrill, 'kind' | 'fen'>, square: string): TapCounts {
  const chess = load(d.fen);
  const p = chess?.get(square as Square);
  if (!chess || !p) return 'empty';
  if (p.type === 'p') return 'pawn';
  if (d.kind === 'loose_pieces') return p.type === 'k' ? 'king' : 'yes';
  // "Threat?": the player is the side to move in the position shown, and only the player's own pieces can be the answer
  return p.color === chess.turn() ? 'yes' : 'theirs';
}

/**
 * Why one square is, or is not, an answer of a tap question: one plain sentence, and the piece to draw
 * an arrow from (the protector, or the attacker).
 */
export function explainTap(d: CheckDrill, square: string): { text: string; from?: string } {
  const chess = load(d.fen);
  if (!chess || !chess.get(square as Square)) return { text: '' };
  const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const name = nameAt(chess, square, d.orientation);
  const isAnswer = (d.squares ?? []).includes(square);
  if (d.kind === 'loose_pieces') {
    if (isAnswer) return { text: `Nothing protects ${name}.` };
    const guards = protectorsOf(d.fen, square);
    if (!guards.length) return { text: `${up(name)} does not count here.` };
    return { text: `${up(name)} is protected by ${nameAt(chess, guards[0], d.orientation)}.`, from: guards[0] };
  }
  if (isAnswer) {
    const from = d.attacks?.find((a) => a.target === square)?.from;
    return from
      ? { text: `${up(nameAt(chess, from, d.orientation))} now attacks ${name}.`, from }
      : { text: `Their move attacks ${name}.` };
  }
  return { text: `Their move does not attack ${name}.` };
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], r: () => number): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Games looked at for one round, at most (the board maths is slow on hundreds of games). */
const MAX_GAMES_SCANNED = 60;

type Pool = 'their_move' | 'loose_pieces' | 'safe_yes' | 'safe_no' | 'forcing_yes' | 'forcing_no';

function theirMoveDrill(g: GameRecord, m: MoveRecord): CheckDrill | null {
  const attacks = attacksByMove(m.fenBefore, m.uci);
  const squares = attacks.map((a) => a.target);
  if (!squares.length || squares.length > 3) return null;
  const after = load(m.fenAfter);
  if (!after || after.isGameOver()) return null;
  return {
    id: `their_move:${g.id}:${m.ply}`, kind: 'their_move', fen: m.fenAfter, orientation: g.playerColor,
    move: { uci: m.uci, san: m.san }, squares, attacks, gameId: g.id, ply: m.ply,
    explain: `After ${sanToWords(m.san)}, they attack ${joinAnd(squares.map((s) => nameAt(after, s, g.playerColor)))}.`,
  };
}

function looseDrill(g: GameRecord, m: MoveRecord): CheckDrill | null {
  const loose = loosePieces(m.fenBefore);
  if (!loose.length || loose.length > 4) return null;
  // Rooks still in their starting corners are technically unprotected in almost every opening.
  // They make dull, confusing questions, so those positions are left out.
  const corner = (p: { square: string; color: Color; role: PieceRole }) =>
    p.role === 'rook' && (p.color === 'white' ? ['a1', 'h1'] : ['a8', 'h8']).includes(p.square);
  if (loose.some(corner)) return null;
  // Never ask about a position where "protected" can be argued (a protector that is pinned to its king).
  if (protectionIsArguable(m.fenBefore)) return null;
  const chess = load(m.fenBefore);
  if (!chess) return null;
  const squares = loose.map((p) => p.square).sort();
  return {
    id: `loose_pieces:${g.id}:${m.ply}`, kind: 'loose_pieces', fen: m.fenBefore, orientation: g.playerColor,
    squares, gameId: g.id, ply: m.ply,
    explain: `Nothing protects ${joinAnd(squares.map((s) => nameAt(chess, s, g.playerColor)))}.`,
  };
}

function safeDrill(g: GameRecord, m: MoveRecord, needYes: boolean, needNo: boolean): { pool: Pool; drill: CheckDrill } | null {
  // Cheap filters first: the board maths below is the slow part.
  if (!(needNo && m.loss >= 10) && !(needYes && m.loss < 5)) return null;
  const reason = unsafeReasonWords(m.fenBefore, m.uci);
  const base = {
    id: `my_move_safe:${g.id}:${m.ply}`, kind: 'my_move_safe' as const, fen: m.fenBefore, orientation: g.playerColor,
    move: { uci: m.uci, san: m.san }, gameId: g.id, ply: m.ply,
  };
  if (reason && m.loss >= 10) return { pool: 'safe_no', drill: { ...base, safe: false, explain: reason } };
  if (!reason && m.loss < 5) {
    return { pool: 'safe_yes', drill: { ...base, safe: true, explain: `After ${sanToWords(m.san)}, they have no checkmate and no capture that wins something.` } };
  }
  return null;
}

function forcingDrill(g: GameRecord, m: MoveRecord, needYes: boolean, needNo: boolean): { pool: Pool; drill: CheckDrill } | null {
  const maybeYes = needYes && m.bestIsForcing !== false && !!m.bestUci;
  const maybeNo = needNo && !m.decided && m.loss < 5;
  if (!maybeYes && !maybeNo) return null;
  const chess = load(m.fenBefore);
  if (!chess || chess.isGameOver()) return null;
  const wins = forcingWins(m.fenBefore);
  const base = {
    id: `forcing:${g.id}:${m.ply}`, kind: 'forcing' as const, fen: m.fenBefore, orientation: g.playerColor,
    gameId: g.id, ply: m.ply,
  };
  if (!wins.length) {
    if (m.decided || m.loss >= 5) return null;
    return { pool: 'forcing_no', drill: { ...base, moves: [], explain: 'No check or capture wins anything here, so a quiet move is fine.' } };
  }
  if (wins.length > 3 || !m.bestUci || !wins.includes(m.bestUci)) return null;
  const first = m.bestUci;
  const san = uciToSan(m.fenBefore, first) ?? first;
  const mate = mateInOneMoves(m.fenBefore).includes(first);
  const words = sanToWords(san);
  const explain = mate
    ? `${words.charAt(0).toUpperCase()}${words.slice(1)} (the green arrow).`
    : `${words.charAt(0).toUpperCase()}${words.slice(1)} (the green arrow) wins ${nameAt(chess, first.slice(2, 4), g.playerColor)}, and they cannot win enough back.`;
  // The move the explanation names goes first: it is the one drawn as the answer.
  return { pool: 'forcing_yes', drill: { ...base, moves: [first, ...wins.filter((w) => w !== first)], explain } };
}

/**
 * Picks positions from the player's own analysed games where the answer is clear,
 * balanced across the four kinds, and half safe / half unsafe for "Safe?".
 */
export function makeCheckDrills(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, count: number, seed: number,
  mix?: Partial<Record<CheckKind, number>>,
): CheckDrill[] {
  const r = rng(seed);
  const pools: Record<Pool, CheckDrill[]> = {
    their_move: [], loose_pieces: [], safe_yes: [], safe_no: [], forcing_yes: [], forcing_no: [],
  };
  const all = Object.keys(pools) as Pool[];

  // Quotas: a quarter per check unless a mix is given; "safe?" split half and half; "forcing" a little more often has an answer.
  const per = Math.floor(count / 4);
  const extra = count - per * 4;
  const kinds: CheckKind[] = ['their_move', 'forcing', 'my_move_safe', 'loose_pieces'];
  const quota: Record<Pool, number> = { their_move: 0, loose_pieces: 0, safe_yes: 0, safe_no: 0, forcing_yes: 0, forcing_no: 0 };
  kinds.forEach((k, i) => {
    const n = mix ? Math.max(0, Math.round(mix[k] ?? 0)) : per + (i < extra ? 1 : 0);
    if (k === 'their_move') quota.their_move = n;
    else if (k === 'loose_pieces') quota.loose_pieces = n;
    else if (k === 'my_move_safe') { quota.safe_no = Math.ceil(n / 2); quota.safe_yes = n - quota.safe_no; }
    else { quota.forcing_yes = Math.ceil(n / 2); quota.forcing_no = n - quota.forcing_yes; }
  });
  // Collect a few more than needed for variety, then stop: scanning every game is slow.
  const want = Object.fromEntries(all.map((p) => [p, Math.max(2, quota[p] * 2)])) as Record<Pool, number>;
  const hungFirst: CheckDrill[] = [];
  const size = (p: Pool) => pools[p].length + (p === 'safe_no' ? hungFirst.length : 0);
  const need = (p: Pool) => size(p) < want[p];

  let scanned = 0;
  for (const g of shuffle(games.filter((x) => analyses[x.id]), r)) {
    if (!all.some(need) || scanned++ >= MAX_GAMES_SCANNED) break;
    const a = analyses[g.id];
    const hung = new Set(a.ledger.filter((e) => e.cause === 'hung_piece').map((e) => e.ply));
    const moves = a.moves;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m.ply <= 4) continue;
      if (!m.isPlayer) {
        const next = moves[i + 1];
        if (next?.isPlayer && need('their_move')) {
          const d = theirMoveDrill(g, m);
          if (d) pools.their_move.push(d);
        }
        continue;
      }
      // Use each position for one kind only, picked at random, so the round does not repeat a board.
      for (const k of shuffle(['loose', 'safe', 'forcing'] as const, r)) {
        let made: { pool: Pool; drill: CheckDrill } | null = null;
        if (k === 'loose') {
          const d = need('loose_pieces') ? looseDrill(g, m) : null;
          made = d ? { pool: 'loose_pieces', drill: d } : null;
        } else if (k === 'safe') {
          made = safeDrill(g, m, need('safe_yes'), need('safe_no') || hung.has(m.ply));
        } else {
          made = forcingDrill(g, m, need('forcing_yes'), need('forcing_no'));
        }
        if (made && !need(made.pool) && !(made.pool === 'safe_no' && hung.has(m.ply))) made = null;
        if (made) {
          if (made.pool === 'safe_no' && hung.has(m.ply)) hungFirst.push(made.drill);
          else pools[made.pool].push(made.drill);
          break;
        }
      }
    }
  }
  // The player's own hung-piece mistakes make the best unsafe examples: they go first.
  pools.safe_no = [...shuffle(hungFirst, r), ...shuffle(pools.safe_no, r)];
  for (const p of all) if (p !== 'safe_no') pools[p] = shuffle(pools[p], r);

  const picked: CheckDrill[] = [];
  for (const p of Object.keys(quota) as Pool[]) picked.push(...pools[p].splice(0, quota[p]));
  // Fill any shortfall from whatever is left, kinds with the fewest picks first.
  while (picked.length < count) {
    const have = (k: CheckKind) => picked.filter((d) => d.kind === k).length;
    const left = (Object.keys(pools) as Pool[]).filter((p) => pools[p].length);
    if (!left.length) break;
    left.sort((a, b) => have(pools[a][0].kind) - have(pools[b][0].kind));
    picked.push(pools[left[0]].shift()!);
  }
  return shuffle(picked, r);
}
