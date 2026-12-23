import { describe, expect, it } from 'vitest';
import { ARROW, arrowPolygon, polygonPoints, squareCentre } from './arrows';
import { PIECE_KEYS, outlineOf, pieceKeyOf, type PieceKey, type Pt } from './outlines';

const on = (m: Record<string, PieceKey>) => (sq: string) => m[sq];
const none = () => undefined;

/** Do two closed outlines touch or overlap? */
function touch(P: Pt[], Q: Pt[]): boolean {
  const side = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const cut = (a: Pt, b: Pt, c: Pt, d: Pt) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  const inside = (p: Pt, shape: Pt[]) => {
    let inIt = false;
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
      const a = shape[i];
      const b = shape[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inIt = !inIt;
    }
    return inIt;
  };
  for (let i = 0; i < P.length; i++) for (let j = 0; j < Q.length; j++) {
    if (cut(P[i], P[(i + 1) % P.length], Q[j], Q[(j + 1) % Q.length])) return true;
  }
  return inside(P[0], Q) || inside(Q[0], P);
}

/** The outline of a piece standing on a square, as the board shows it with White at the bottom. */
function placed(key: PieceKey, square: string): Pt[] {
  const c = squareCentre(square, 'white');
  return outlineOf(key).map((p) => [p[0] + c[0], p[1] + c[1]]);
}

/** Every arrow from one square to another, for every pair of pieces: the ones that touch a piece at either end. */
function badArrows(from: string, to: string): string[] {
  const bad: string[] = [];
  for (const a of PIECE_KEYS) for (const b of PIECE_KEYS) {
    const shape = arrowPolygon(from, to, 'white', on({ [from]: a, [to]: b }));
    if (!shape || touch(shape, placed(a, from)) || touch(shape, placed(b, to))) bad.push(`${a} ${from} -> ${b} ${to}`);
  }
  return bad;
}

describe('squareCentre', () => {
  it('puts a1 bottom-left for White and top-right for Black', () => {
    expect(squareCentre('a1', 'white')).toEqual([0.5, 7.5]);
    expect(squareCentre('h8', 'white')).toEqual([7.5, 0.5]);
    expect(squareCentre('a1', 'black')).toEqual([7.5, 0.5]);
    expect(squareCentre('e4', 'black')).toEqual([3.5, 3.5]);
  });
});

describe('pieceKeyOf', () => {
  it('reads the letters of a FEN', () => {
    expect(pieceKeyOf('N')).toBe('white-knight');
    expect(pieceKeyOf('q')).toBe('black-queen');
    expect(pieceKeyOf(undefined)).toBeUndefined();
    expect(pieceKeyOf('x')).toBeUndefined();
  });
});

describe('arrowPolygon', () => {
  it('needs two different, real squares', () => {
    expect(arrowPolygon('e4', 'e4', 'white', none)).toBeNull();
    expect(arrowPolygon('e9', 'e4', 'white', none)).toBeNull();
    expect(arrowPolygon('', 'e4', 'white', none)).toBeNull();
  });

  it('never covers the piece it starts from or the piece it points at: every pair of pieces, next door, two apart and a knight jump away', () => {
    let tried = 0;
    const bad: string[] = [];
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (!(ax + ay) || !(ax === ay || !ax || !ay || ax + ay === 3)) continue;
      const to = 'abcdefgh'[3 + dx] + String(4 + dy);
      tried += PIECE_KEYS.length * PIECE_KEYS.length;
      bad.push(...badArrows('d4', to));
    }
    expect(tried).toBe(3456);
    expect(bad).toEqual([]);
  });

  it('never covers them on the long lines either, nor along the edge of the board', () => {
    const bad = [['a1', 'a8'], ['a1', 'h8'], ['a1', 'h1'], ['h1', 'a8'], ['a8', 'b8'], ['h4', 'h5'], ['a1', 'b1']].flatMap(([f, t]) => badArrows(f, t));
    expect(bad).toEqual([]);
  });

  it('starts at the edge of its own piece, with a hair of air', () => {
    // a white rook on e1: its top edge is 0.318 above the centre of the square
    const poly = arrowPolygon('e1', 'e5', 'white', on({ e1: 'white-rook' }))!;
    const startY = Math.max(...poly.map((p) => p[1]));
    expect(startY).toBeCloseTo(7.5 - 0.318 - ARROW.gap, 3);
  });

  it('stops at the edge of the piece it points at, with a hair of air', () => {
    // a pawn on e7 seen from below: its flat bottom is 0.396 under the centre of the square
    const poly = arrowPolygon('e1', 'e7', 'white', on({ e1: 'white-rook', e7: 'black-pawn' }))!;
    const tipY = Math.min(...poly.map((p) => p[1]));
    expect(tipY).toBeCloseTo(1.5 + 0.396 + ARROW.gap, 2);
  });

  it('to an empty square, it stops at a hidden circle round the centre, as if a small piece stood there', () => {
    const poly = arrowPolygon('e2', 'e4', 'white', on({ e2: 'white-pawn' }))!;
    const tipY = Math.min(...poly.map((p) => p[1]));
    expect(tipY).toBeCloseTo(4.5 + ARROW.emptyStop + ARROW.gap, 3);
  });

  it('arrows that meet on one empty square from eight sides never overlap', () => {
    const from = ['a4', 'b1', 'e1', 'h1', 'h4', 'h7', 'e8', 'a8']; // left, below-left, below, below-right, ...
    for (const pieces of [none, on({ a4: 'white-rook', b1: 'white-bishop', e1: 'white-queen', h1: 'black-bishop' })]) {
      const shapes = from.map((f) => arrowPolygon(f, 'e4', 'white', pieces)!);
      for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
        expect(touch(shapes[i], shapes[j]), `${from[i]} and ${from[j]}`).toBe(false);
      }
    }
  });

  it('from an empty square, it starts a fixed step from the centre', () => {
    const poly = arrowPolygon('e2', 'e4', 'white', none)!;
    expect(Math.max(...poly.map((p) => p[1]))).toBeCloseTo(6.5 - ARROW.noPiece, 3);
  });

  it('is one straight shape of 7 corners: a shaft and a head', () => {
    const poly = arrowPolygon('a1', 'h8', 'white', on({ a1: 'white-bishop', h8: 'black-rook' }))!;
    expect(poly).toHaveLength(7);
    // the shaft is ARROW.shaft wide: its two starting corners are that far apart
    const [a, g] = [poly[0], poly[6]];
    expect(Math.hypot(a[0] - g[0], a[1] - g[1])).toBeCloseTo(ARROW.shaft, 3);
  });

  it('a knight arrow bends once (9 corners), the long leg first when nothing is in the way', () => {
    const poly = arrowPolygon('g1', 'f3', 'white', on({ g1: 'white-knight' }))!; // two up, one left
    expect(poly).toHaveLength(9);
    // long leg first: it goes up the g-file, so its starting corners are on that file (x close to 6.5)
    expect(poly[0][0]).toBeCloseTo(6.5 + ARROW.shaft / 2, 3);
    expect(poly[8][0]).toBeCloseTo(6.5 - ARROW.shaft / 2, 3);
  });

  it('a knight arrow goes round the corner that crosses fewer pieces', () => {
    // e5 -> f3, long leg first, would cross e4 and e3; the other way crosses f5 and f4
    const blocked = on({ e5: 'white-knight', e4: 'white-pawn', e3: 'white-pawn' });
    const poly = arrowPolygon('e5', 'f3', 'white', blocked)!;
    // short leg first: it leaves e5 sideways, so its starting corners share the same x
    expect(poly[0][0]).toBeCloseTo(poly[8][0], 3);
    const free = arrowPolygon('e5', 'f3', 'white', on({ e5: 'white-knight' }))!;
    expect(free[0][1]).toBeCloseTo(free[8][1], 3); // long leg first: it leaves e5 downwards
  });

  it('between two next-door pieces only the head is drawn, small enough to fit', () => {
    const poly = arrowPolygon('d4', 'e4', 'white', on({ d4: 'white-queen', e4: 'black-queen' }))!;
    expect(poly).toHaveLength(3);
    const width = Math.max(...poly.map((p) => p[1])) - Math.min(...poly.map((p) => p[1]));
    expect(width).toBeLessThan(ARROW.headHalf * 2);
    expect(width).toBeGreaterThanOrEqual(ARROW.headHalf * 2 * ARROW.minHead - 1e-6);
  });

  it('is its own mirror image: left to right, and seen from the other side of the board', () => {
    const mirror = (poly: Pt[]) => poly.map((p) => [8 - p[0], p[1]] as Pt);
    const same = (a: Pt[], b: Pt[]) => {
      const key = (p: Pt) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
      expect(a.map(key).sort()).toEqual(b.map(key).sort());
    };
    same(mirror(arrowPolygon('b1', 'c3', 'white', none)!), arrowPolygon('g1', 'f3', 'white', none)!);
    same(mirror(arrowPolygon('a1', 'd4', 'white', none)!), arrowPolygon('h1', 'e4', 'white', none)!);
    // the same two screen squares with the same pieces give the same shape whichever side is at the bottom
    const white = arrowPolygon('e2', 'e4', 'white', on({ e2: 'white-rook', e4: 'black-pawn' }))!;
    const black = arrowPolygon('d7', 'd5', 'black', on({ d7: 'white-rook', d5: 'black-pawn' }))!;
    same(white, black);
  });

  it('is slim enough for the board, and wide enough to see', () => {
    expect(ARROW.shaft).toBeLessThanOrEqual(0.2);
    expect(ARROW.headHalf * 2).toBeLessThan(0.5);
    expect(ARROW.opacity).toBeGreaterThan(0.7);
    expect(ARROW.opacity).toBeLessThan(0.9);
  });
});

describe('polygonPoints', () => {
  it('writes the corners for an SVG polygon, to three decimals', () => {
    expect(polygonPoints([[0.12345, 1], [2, 3.5]])).toBe('0.123,1 2,3.5');
  });
});
