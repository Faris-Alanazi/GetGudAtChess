// Where a piece ends. The outline drawn round each piece picture, so an arrow can start at the edge of its own
// piece and stop at the edge of the piece it points at, never on top of either.
//
// Units: one square = 1, measured from the centre of the square, x to the right, y down.
// Measured in a browser: every picture of the classic set (pieces.css) drawn 450 x 450 on a canvas, pixels with
// alpha above 32 count as piece, then the outline round the whole piece (convex hull, simplified to 0.004).
// A picture that changes must be measured again: pieces.test.ts fails when one does.
// The flat "symbols" set is cut from the same pictures, so it shares these outlines.

export type PieceKey = `${'white' | 'black'}-${'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king'}`;
export type Pt = [number, number];

const PAWN: Pt[] = [[-0.273, 0.344], [-0.258, 0.256], [-0.1, -0.251], [-0.064, -0.298], [-0.04, -0.311], [-0.007, -0.318], [0.027, -0.316], [0.058, -0.302], [0.084, -0.278], [0.102, -0.247], [0.256, 0.249], [0.273, 0.342], [0.271, 0.396], [-0.271, 0.396]];
const BISHOP: Pt[] = [[-0.384, 0.34], [-0.184, -0.149], [-0.062, -0.362], [-0.04, -0.384], [-0.007, -0.396], [0.027, -0.391], [0.056, -0.371], [0.184, -0.149], [0.384, 0.34], [0.38, 0.358], [0.369, 0.369], [0.34, 0.38], [-0.34, 0.38], [-0.371, 0.367]];
const KNIGHT: Pt[] = [[-0.384, 0.073], [-0.216, -0.342], [-0.196, -0.356], [-0.027, -0.362], [0.187, -0.229], [0.233, -0.187], [0.273, -0.133], [0.318, -0.038], [0.336, 0.027], [0.356, 0.147], [0.362, 0.258], [0.362, 0.371], [0.351, 0.384], [-0.173, 0.384], [-0.364, 0.16], [-0.38, 0.127]];
const WHITE_ROOK: Pt[] = [[-0.318, 0.296], [-0.273, -0.304], [-0.26, -0.318], [0.26, -0.318], [0.269, -0.313], [0.318, 0.293], [0.318, 0.373], [0.304, 0.384], [-0.304, 0.384], [-0.318, 0.371]];
const BLACK_ROOK: Pt[] = [[-0.318, 0.296], [-0.273, -0.304], [-0.258, -0.318], [0.26, -0.318], [0.271, -0.309], [0.318, 0.296], [0.318, 0.369], [0.304, 0.384], [-0.302, 0.384], [-0.318, 0.371]];
const WHITE_QUEEN: Pt[] = [[-0.429, -0.24], [-0.42, -0.267], [-0.4, -0.287], [-0.213, -0.369], [-0.007, -0.396], [0.213, -0.358], [0.4, -0.287], [0.42, -0.267], [0.429, -0.242], [0.427, -0.216], [0.284, 0.349], [0.26, 0.373], [0.091, 0.389], [-0.091, 0.389], [-0.189, 0.382], [-0.26, 0.373], [-0.287, 0.353], [-0.296, 0.338]];
const BLACK_QUEEN: Pt[] = [[-0.429, -0.244], [-0.416, -0.273], [-0.4, -0.287], [-0.209, -0.36], [-0.011, -0.384], [0.209, -0.36], [0.4, -0.287], [0.416, -0.273], [0.429, -0.244], [0.429, -0.222], [0.284, 0.349], [0.264, 0.371], [0.227, 0.384], [0.142, 0.404], [0.049, 0.416], [-0.049, 0.416], [-0.153, 0.402], [-0.262, 0.373], [-0.287, 0.353], [-0.296, 0.338], [-0.429, -0.222]];
/** The king WITHOUT its cross: its top is the crown, at -0.251. */
const KING: Pt[] = [[-0.389, -0.013], [-0.384, -0.042], [-0.367, -0.087], [-0.344, -0.118], [-0.311, -0.144], [-0.007, -0.251], [0.02, -0.249], [0.304, -0.142], [0.333, -0.122], [0.36, -0.093], [0.378, -0.062], [0.387, -0.027], [0.38, 0.033], [0.236, 0.336], [0.18, 0.364], [0.127, 0.382], [0.027, 0.398], [-0.049, 0.398], [-0.14, 0.384], [-0.202, 0.364], [-0.256, 0.338], [-0.378, 0.049]];

const OUTLINE: Record<PieceKey, Pt[]> = {
  'white-pawn': PAWN, 'black-pawn': PAWN,
  'white-bishop': BISHOP, 'black-bishop': BISHOP,
  'white-knight': KNIGHT, 'black-knight': KNIGHT,
  'white-rook': WHITE_ROOK, 'black-rook': BLACK_ROOK,
  'white-queen': WHITE_QUEEN, 'black-queen': BLACK_QUEEN,
  'white-king': KING, 'black-king': KING,
};

export const PIECE_KEYS = Object.keys(OUTLINE) as PieceKey[];

/** The outline round a whole piece, from the centre of its square. */
export function outlineOf(key: PieceKey): Pt[] {
  return OUTLINE[key];
}

const LETTER_ROLE: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** "N" -> "white-knight", "q" -> "black-queen" (the letters of a FEN). */
export function pieceKeyOf(letter: string | undefined): PieceKey | undefined {
  const role = letter ? LETTER_ROLE[letter.toLowerCase()] : undefined;
  if (!role) return undefined;
  return `${letter === letter!.toUpperCase() ? 'white' : 'black'}-${role}` as PieceKey;
}

const dots = new Map<PieceKey, Pt[]>();
/** The outline as a close row of points (one every 0.002 of a square). */
function dotsOf(key: PieceKey): Pt[] {
  let list = dots.get(key);
  if (!list) {
    const poly = OUTLINE[key];
    list = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.002));
      for (let k = 0; k < n; k++) list.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    dots.set(key, list);
  }
  return list;
}

/**
 * THE START of an arrow. How far a piece reaches from the centre of its square in direction `d` (a unit vector),
 * inside a strip of half-width `half` round the line of the arrow. A flat end of that width placed there just
 * touches the outline.
 */
export function reach(key: PieceKey, d: Pt, half: number): number {
  let far = 0;
  for (const [rx, ry] of dotsOf(key)) {
    if (Math.abs(-rx * d[1] + ry * d[0]) <= half) far = Math.max(far, rx * d[0] + ry * d[1]);
  }
  return far;
}

/**
 * THE END of an arrow. How far before the centre of a piece the tip stops, for an arrow arriving in direction `d`
 * with a head `headLength` long and `headHalf` wide on each side: the whole head is pushed towards the piece
 * until it would touch the outline.
 */
export function stopBefore(key: PieceKey, d: Pt, headHalf: number, headLength: number): number {
  let apex = Infinity;
  for (const [rx, ry] of dotsOf(key)) {
    const v = Math.abs(-rx * d[1] + ry * d[0]);
    if (v < headHalf) apex = Math.min(apex, rx * d[0] + ry * d[1] + (v * headLength) / headHalf);
  }
  return -apex;
}
