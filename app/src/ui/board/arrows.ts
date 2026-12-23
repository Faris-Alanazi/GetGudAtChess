// The shape of a board arrow, in board units (one square = 1, the board is 8 x 8, top-left is 0,0).
//
// How arrows sit on the board (see Board.tsx): one filled shape, a little see-through, drawn OVER the pieces.
// An arrow STARTS at the edge of the piece it comes from and STOPS at the edge of the piece it points at.
// On an empty square it stops at a hidden circle round the centre, as if a small piece stood there, so arrows that
// meet there stay apart. It never covers either of them; whatever stands in between may be covered. Where a piece ends is measured
// from its picture (outlines.ts), so this holds for every piece from every direction, not for a fixed distance.
import type { Color } from '../../contracts/types';
import { type PieceKey, type Pt, reach, stopBefore } from './outlines';

/** One shape for every arrow on every board, in squares. */
export const ARROW = {
  /** width of the shaft */
  shaft: 0.19,
  headLength: 0.35,
  /** half the width of the head */
  headHalf: 0.24,
  /** the hair of air between an end of the arrow and the piece there */
  gap: 0.03,
  /**
   * an empty target: the tip stops at a hidden circle of this radius round the centre, as if a small piece stood
   * there, so arrows that meet on one empty square from different sides never overlap
   */
  emptyStop: 0.3,
  /** no piece on the starting square: the arrow begins this far from its centre */
  noPiece: 0.3,
  /** a shaft shorter than this is left out: the head alone */
  minShaft: 0.06,
  /** two pieces with hardly any room between them: the head shrinks to fit, but not below this part of its size */
  minHead: 0.2,
  /** how see-through the arrow is (1 = solid) */
  opacity: 0.82,
} as const;

const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const left = (d: Pt): Pt => [-d[1], d[0]];
function unit(a: Pt, b: Pt): Pt {
  const d = sub(b, a);
  const len = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / len, d[1] / len];
}

/** Centre of a square in board units, for the side that is at the bottom. */
export function squareCentre(sq: string, orientation: Color): Pt {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return orientation === 'white' ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5];
}

function isSquare(sq: string): boolean {
  return /^[a-h][1-8]$/.test(sq);
}

/** The square under a point of the board, for the side that is at the bottom. */
function squareAt(p: Pt, orientation: Color): string {
  const col = Math.floor(p[0]);
  const row = Math.floor(p[1]);
  const file = orientation === 'white' ? col : 7 - col;
  const rank = orientation === 'white' ? 7 - row : row;
  return 'abcdefgh'[file] + String(rank + 1);
}

/**
 * The outline of the arrow from one square to another, as the corners of one closed shape.
 * `pieceOn` says which piece stands on a square (undefined: none).
 * A knight's move bends once: the way round the corner that crosses fewer pieces is taken, and with nothing to
 * choose, the long leg comes first. Every other arrow is one straight line.
 * Returns null for a wrong square name or an arrow to the same square.
 */
export function arrowPolygon(
  from: string,
  to: string,
  orientation: Color,
  pieceOn: (square: string) => PieceKey | undefined,
): Pt[] | null {
  if (!isSquare(from) || !isSquare(to) || from === to) return null;
  const A = squareCentre(from, orientation);
  const B = squareCentre(to, orientation);
  const adx = Math.abs(B[0] - A[0]);
  const ady = Math.abs(B[1] - A[1]);
  let corner: Pt | null = null;
  if ((adx === 1 && ady === 2) || (adx === 2 && ady === 1)) {
    const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const longFirst: Pt = ady === 2 ? [A[0], B[1]] : [B[0], A[1]];
    const shortFirst: Pt = ady === 2 ? [B[0], A[1]] : [A[0], B[1]];
    // each way crosses two squares: its corner and the middle of its long leg
    const busy = (list: Pt[]) => list.filter((p) => !!pieceOn(squareAt(p, orientation))).length;
    corner = busy([shortFirst, mid(shortFirst, B)]) < busy([longFirst, mid(A, longFirst)]) ? shortFirst : longFirst;
  }

  const d1 = unit(A, corner ?? B);
  const d2 = unit(corner ?? A, B);
  const origin = pieceOn(from);
  const target = pieceOn(to);
  const h = ARROW.shaft / 2;
  const nA = left(d1);
  const nB = left(d2);
  /** how far from the centre of its own square the arrow begins, for a flat end of this half-width */
  const startAt = (half: number) => (origin ? reach(origin, d1, half) + ARROW.gap : ARROW.noPiece);
  /** the head, k times its normal size, pushed up to the piece it points at */
  const headOf = (k: number) => {
    const tip = target
      ? sub(B, mul(d2, stopBefore(target, d2, ARROW.headHalf * k, ARROW.headLength * k) + ARROW.gap))
      : sub(B, mul(d2, ARROW.emptyStop + ARROW.gap));
    const base = sub(tip, mul(d2, ARROW.headLength * k));
    const w = ARROW.headHalf * k;
    return { base, points: [add(base, mul(nB, w)), tip, sub(base, mul(nB, w))] as Pt[] };
  };

  if (corner) {
    const head = headOf(1);
    const start = add(A, mul(d1, startAt(h)));
    const turn = add(nA, nB);
    return [
      add(start, mul(nA, h)), add(corner, mul(turn, h)), add(head.base, mul(nB, h)),
      ...head.points,
      sub(head.base, mul(nB, h)), sub(corner, mul(turn, h)), sub(start, mul(nA, h)),
    ];
  }

  /** the flat side of the head, measured from the centre of the starting square */
  const baseFrom = (k: number) => dot(sub(headOf(k).base, A), d2);
  const fits = (k: number) => baseFrom(k) >= startAt(ARROW.headHalf * k);
  if (fits(1)) {
    const head = headOf(1);
    const begin = startAt(h);
    if (baseFrom(1) - begin < ARROW.minShaft) return head.points;
    const start = add(A, mul(d1, begin));
    return [add(start, mul(nA, h)), add(head.base, mul(nB, h)), ...head.points, sub(head.base, mul(nB, h)), sub(start, mul(nA, h))];
  }
  // two pieces with too little room between them for a whole head: the head alone, as large as fits
  let lo: number = ARROW.minHead;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (fits(m)) lo = m;
    else hi = m;
  }
  return headOf(lo).points;
}

const num = (v: number) => (Math.round(v * 1000) / 1000).toString();
/** The corners as the `points` of an SVG polygon. */
export function polygonPoints(poly: Pt[]): string {
  return poly.map((p) => `${num(p[0])},${num(p[1])}`).join(' ');
}

export { pieceKeyOf } from './outlines';
export type { PieceKey, Pt } from './outlines';
