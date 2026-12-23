// Small helpers shared by Play, Board lab and Train.
import { Chess, validateFen } from 'chess.js';
import type { Color, Speed } from '../../contracts/types';

export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');
export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** The ply number of the first move played from a position (1 = White's first move). */
export function firstPlyOf(fen: string): number {
  const full = Number(fen.split(' ')[5]) || 1;
  return (full - 1) * 2 + (turnOf(fen) === 'white' ? 1 : 2);
}

/** Same speed bands as chess.com: estimated time = base + 40 x increment. */
export function speedOf(base: number, inc: number): Speed {
  const est = base + 40 * inc;
  if (est < 180) return 'bullet';
  if (est < 600) return 'blitz';
  return 'rapid';
}

/** A position check in plain words. Returns null when the position can be played. */
export function positionProblem(fen: string): string | null {
  const board = fen.split(' ')[0] ?? '';
  const count = (ch: string) => board.split('').filter((c) => c === ch).length;
  if (count('K') !== 1 || count('k') !== 1) return 'Each side needs exactly one king.';
  const rows = board.split('/');
  if (rows.length === 8 && (/[pP]/.test(rows[0]) || /[pP]/.test(rows[7]))) return 'Pawns cannot stand on the first or last row.';
  if (!validateFen(fen).ok) return 'This position is not valid.';
  try {
    // The side that is NOT to move must not be in check.
    const parts = fen.split(' ');
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    const flipped = new Chess(parts.join(' '));
    if (flipped.inCheck()) return 'The side that is not to move is in check. That cannot happen.';
  } catch {
    return 'This position is not valid.';
  }
  return null;
}

/** A clock reading: 4:05, or 0:07.3 under ten seconds. */
export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 10_000) {
    const s = Math.floor(t / 100) / 10;
    return `0:${s.toFixed(1).padStart(4, '0')}`;
  }
  const total = Math.ceil(t / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Can this side still checkmate in theory? A lone king, or a king and one bishop or knight, cannot. */
export function canMate(fen: string, color: Color): boolean {
  const board = fen.split(' ')[0];
  const mine = board.split('').filter((c) => /[a-z]/i.test(c) && (color === 'white' ? c === c.toUpperCase() : c === c.toLowerCase()));
  const kinds = mine.map((c) => c.toLowerCase()).filter((c) => c !== 'k');
  if (kinds.some((k) => k === 'p' || k === 'r' || k === 'q')) return true;
  return kinds.length >= 2;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function splitUci(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  const p = uci.slice(4, 5);
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: p ? (p as 'q' | 'r' | 'b' | 'n') : undefined };
}
