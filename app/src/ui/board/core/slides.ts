// From one position to the next: which piece went where. A position only says what stands on each square; a board that
// slides its pieces must know that the knight on f3 is the one that stood on g1. Every piece gets a number that it
// keeps for as long as it is on the board, also when a pawn becomes a queen.
import { colorOf, readPlacement } from './placement';

export interface Change {
  /** Pieces that went from one square to another. The letter can differ (a pawn that became a queen, or a step back). */
  moves: { from: string; to: string }[];
  /** Squares whose piece is gone: it was taken. */
  gone: string[];
  /** Squares with a piece that came from nowhere: a step back from a capture, another position. */
  fresh: string[];
}

const distance = (a: string, b: string): number => (a.charCodeAt(0) - b.charCodeAt(0)) ** 2 + (Number(a[1]) - Number(b[1])) ** 2;
const isPawn = (letter: string) => letter === 'P' || letter === 'p';

/** A pawn on one side and a piece of its colour on its last row on the other: the pawn that promoted, or did not yet. */
function samePawn(a: string, sqA: string, b: string, sqB: string): boolean {
  if (colorOf(a) !== colorOf(b) || isPawn(a) === isPawn(b) || /k/i.test(a + b)) return false;
  const last = colorOf(a) === 'white' ? '8' : '1';
  return (isPawn(a) ? sqB : sqA)[1] === last;
}

export function changeOf(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Change {
  // whatever stands on the same square in both has not moved
  let left = [...before].filter(([sq, letter]) => after.get(sq) !== letter);
  let come = [...after].filter(([sq, letter]) => before.get(sq) !== letter);
  const moves: Change['moves'] = [];
  /** Pairs up what is left, the nearest first, so two equal pieces do not cross. */
  const pair = (fits: (a: string, sqA: string, b: string, sqB: string) => boolean) => {
    const pairs = left.flatMap(([from, a]) => come.filter(([to, b]) => fits(a, from, b, to)).map(([to]) => ({ from, to, far: distance(from, to) })));
    pairs.sort((p, q) => p.far - q.far);
    const used = new Set<string>();
    const filled = new Set<string>();
    for (const { from, to } of pairs) {
      if (used.has(from) || filled.has(to)) continue;
      used.add(from);
      filled.add(to);
      moves.push({ from, to });
    }
    left = left.filter(([sq]) => !used.has(sq));
    come = come.filter(([sq]) => !filled.has(sq));
  };
  pair((a, _, b) => a === b);
  pair(samePawn);
  return { moves, gone: left.map(([sq]) => sq), fresh: come.map(([sq]) => sq) };
}

/** A piece on the board. */
export interface Standing {
  id: number;
  letter: string;
  square: string;
  /** It came to this square in the last change: it passes over the others. */
  moved: boolean;
  /** It stands there at once: he put it there with his own hand, or the board was turned. */
  still: boolean;
  /** It was taken: it fades out where it stood. */
  gone: boolean;
}
/** Always in the order of their numbers. A list that changes its order makes the browser take pieces out of the page and
 *  put them back, and a piece that was put back forgets that it was sliding. */
export interface Scene { pieces: Standing[]; next: number }

export function sceneOf(placement: string): Scene {
  const pieces = [...readPlacement(placement)].map(([square, letter], id) => ({ id, letter, square, moved: false, still: true, gone: false }));
  return { pieces, next: pieces.length };
}

export interface How {
  /** Taken pieces fade out. False: they are gone at once. */
  fade: boolean;
  /** Nothing slides: the board was turned. */
  still: boolean;
  /** The move he just made by dropping the piece there. */
  byHand: { from: string; to: string } | null;
}

/** The pieces on the board when the page shows the next position. */
export function follow(scene: Scene, placement: string, { fade, still, byHand }: How): Scene {
  const after = readPlacement(placement);
  const { moves, gone, fresh } = changeOf(new Map(scene.pieces.filter((p) => !p.gone).map((p) => [p.square, p.letter])), after);
  const to = new Map(moves.map((m) => [m.from, m.to]));
  const taken = new Set(gone);
  const waiting = new Set(fresh);
  const pieces: Standing[] = [];
  for (const p of scene.pieces) {
    if (p.gone) {
      if (!fade || still) continue;
      // a step back while it still fades: it is the same piece
      const back = after.get(p.square) === p.letter && waiting.delete(p.square);
      pieces.push(back ? { ...p, gone: false } : p);
      continue;
    }
    if (taken.has(p.square)) {
      if (fade && !still) pieces.push({ ...p, gone: true });
      continue;
    }
    const goes = to.get(p.square);
    const square = goes ?? p.square;
    pieces.push({
      ...p, square, letter: after.get(square)!, moved: goes !== undefined,
      // a piece that is not part of this change keeps what it had: it may still be on its way from the last one
      still: still || (goes === undefined ? p.still : byHand?.from === p.square && byHand.to === goes),
    });
  }
  let next = scene.next;
  for (const square of waiting) pieces.push({ id: next++, letter: after.get(square)!, square, moved: false, still: true, gone: false });
  return { pieces, next };
}

/** A taken piece has faded out. */
export function forget(scene: Scene, id: number): Scene {
  return { ...scene, pieces: scene.pieces.filter((p) => p.id !== id || !p.gone) };
}
