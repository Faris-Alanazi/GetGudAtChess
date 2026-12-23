import type { Chess, Color as CjColor, Move, PieceSymbol, Square } from 'chess.js';
import type { TacticTag } from '../contracts/types';
import { load, playUci, valueOf } from './board';

const FILES = 'abcdefgh';
const sq = (f: number, r: number): Square => (FILES[f] + String(r + 1)) as Square;
const fr = (s: string): [number, number] => [FILES.indexOf(s[0]), Number(s[1]) - 1];
const onBoard = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const other = (c: CjColor): CjColor => (c === 'w' ? 'b' : 'w');

const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
function rays(piece: PieceSymbol): [number, number][] {
  if (piece === 'r') return ORTHO;
  if (piece === 'b') return DIAG;
  if (piece === 'q') return [...ORTHO, ...DIAG];
  return [];
}

/** Pieces met walking from `from` in direction (df, dr), up to `max`. */
function walk(chess: Chess, from: string, df: number, dr: number, max = 2) {
  const out: { square: Square; type: PieceSymbol; color: CjColor }[] = [];
  let [f, r] = fr(from);
  for (;;) {
    f += df; r += dr;
    if (!onBoard(f, r)) break;
    const p = chess.get(sq(f, r));
    if (p) {
      out.push({ square: sq(f, r), type: p.type, color: p.color });
      if (out.length >= max) break;
    }
  }
  return out;
}

/** Play a uci line; stops at the first illegal move. */
function playLine(fen: string, line: string[]): { chess: Chess; moves: Move[] } | null {
  const chess = load(fen);
  if (!chess) return null;
  const moves: Move[] = [];
  for (const u of line) {
    const m = playUci(chess, u);
    if (!m) break;
    moves.push(m);
  }
  return { chess, moves };
}

function material(chess: Chess, color: CjColor): number {
  let s = 0;
  for (const row of chess.board()) for (const p of row) {
    if (p && p.type !== 'k') s += (p.color === color ? 1 : -1) * valueOf(p.type);
  }
  return s;
}

/** Plies until the side to move has won material (>= 1 pawn, after the reply) or mated: 1, 3, 5... */
export function pliesToGain(fen: string, line: string[]): number | undefined {
  const played = playLine(fen, line);
  const start = load(fen);
  if (!played || !start) return undefined;
  const me = start.turn();
  const base = material(start, me);
  const replay = load(fen)!;
  const n = played.moves.length;
  for (let k = 0; k < n; k++) {
    replay.move(played.moves[k]);
    const ours = k % 2 === 0;
    if (ours && replay.isCheckmate()) return k + 1;
    // material is judged after the opponent's reply (or at the end of the line)
    if ((!ours || k === n - 1) && material(replay, me) - base >= 1) return ours ? k + 1 : k;
  }
  return undefined;
}

export function detectTags(fen: string, line: string[]): TacticTag[] {
  const tags = new Set<TacticTag>();
  const before = load(fen);
  const played = playLine(fen, line);
  if (!before || !played || played.moves.length === 0) return ['unclear'];
  const me = before.turn();
  const them = other(me);
  const moves = played.moves;
  const m0 = moves[0];

  // mates delivered by the side to move
  const end = played.chess;
  if (end.isCheckmate() && moves.length % 2 === 1) {
    const n = (moves.length + 1) / 2;
    if (n === 1) tags.add('mate_in_1');
    else if (n === 2) tags.add('mate_in_2');
    else if (n === 3) tags.add('mate_in_3');
    const kingSq = end.findPiece({ type: 'k', color: them })[0];
    if (kingSq) {
      const [kf, kr] = fr(kingSq);
      const backRank = them === 'w' ? 0 : 7;
      const front = them === 'w' ? 1 : 6;
      const last = moves[moves.length - 1];
      const ownPawnInFront = [-1, 0, 1].some((d) => {
        if (!onBoard(kf + d, front)) return false;
        const p = end.get(sq(kf + d, front));
        return !!p && p.type === 'p' && p.color === them;
      });
      const lastTo = fr(last.to);
      if (kr === backRank && ownPawnInFront && (last.piece === 'r' || last.piece === 'q') && lastTo[1] === backRank) {
        tags.add('back_rank_mate');
      }
    }
  }

  // position right after the first move
  const after = load(m0.after)!;

  if (m0.captured && !m0.isEnPassant() && m0.captured !== 'p') {
    if (before.attackers(m0.to, them).length === 0) tags.add('hanging_piece');
  }

  // fork: the moved piece attacks two or more enemy targets that are worth more or undefended (check counts)
  let targets = 0;
  for (const row of after.board()) for (const p of row) {
    if (!p || p.color !== them) continue;
    if (!after.attackers(p.square, me).includes(m0.to)) continue;
    if (p.type === 'k') { targets++; continue; }
    const defended = after.attackers(p.square, them).length > 0;
    if (valueOf(p.type) > valueOf(m0.piece) || !defended) targets++;
  }
  if (targets >= 2) tags.add('fork');

  // pin / skewer along the moved slider's lines
  for (const [df, dr] of rays(m0.piece)) {
    const hit = walk(after, m0.to, df, dr, 2);
    if (hit.length === 2 && hit[0].color === them && hit[1].color === them) {
      const front = valueOf(hit[0].type);
      const back = valueOf(hit[1].type);
      if (back > front) tags.add('pin');
      else if (front > back) tags.add('skewer');
    }
  }

  // discovered attack: the move opens a line from another own slider onto an enemy piece
  for (const row of after.board()) for (const p of row) {
    if (!p || p.color !== me || p.square === m0.to) continue;
    for (const [df, dr] of rays(p.type)) {
      const hit = walk(after, p.square, df, dr, 1)[0];
      if (!hit || hit.color !== them || (hit.type === 'p')) continue;
      // was m0.from between the slider and the target?
      const [sf, sr] = fr(p.square);
      const [tf, tr] = fr(hit.square);
      const [ff, frr] = fr(m0.from);
      const steps = Math.max(Math.abs(tf - sf), Math.abs(tr - sr));
      let between = false;
      for (let i = 1; i < steps; i++) if (sf + df * i === ff && sr + dr * i === frr) between = true;
      if (between) tags.add('discovered_attack');
    }
  }

  if (after.inCheck()) {
    const k = after.findPiece({ type: 'k', color: them })[0];
    if (k && after.attackers(k, me).length >= 2) tags.add('double_check');
  }

  // removing the defender: the first move captures the only defender of a piece captured later
  if (m0.captured) {
    for (let i = 2; i < moves.length; i += 2) {
      const later = moves[i];
      if (!later.captured) continue;
      const defenders = before.attackers(later.to, them);
      if (defenders.length === 1 && defenders[0] === m0.to) { tags.add('removing_defender'); break; }
    }
  }

  for (let i = 0; i < moves.length; i += 2) if (moves[i].promotion) tags.add('promotion');

  return tags.size ? [...tags] : ['unclear'];
}
