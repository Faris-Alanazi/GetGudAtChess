// Known openings ("book"): which positions belong to opening theory, and what they are called.
// The list itself is built once from the Lichess openings list (public domain) by scripts/build-openings.mjs
// into public/openings/book.json. This file only reads it. It has no imports on purpose: the build
// script loads it directly.

export interface Book {
  /** Opening names, each with its code in the Encyclopaedia of Chess Openings. */
  names: [eco: string, name: string][];
  /** Fingerprint of a known position -> index in `names`, or -1 for a position on the way to a named one. */
  positions: Record<string, number>;
}

/** What identifies a position for the book: the pieces, the side to move, castling rights, the en-passant square. */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** A short, stable fingerprint of a text (53 bits, written in base 36). Same text, same fingerprint, everywhere. */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface BookMove {
  /** The position after this move is still known opening theory. */
  book: boolean;
  /** The opening reached so far (it stays after the game has left the book). */
  eco?: string;
  name?: string;
}

/**
 * Walks a game: `fensAfter[i]` is the position after move i + 1. A move is a book move while every position
 * so far is a known one. The first unknown position ends it for the rest of the game.
 */
export function followBook(book: Book, fensAfter: string[]): BookMove[] {
  const out: BookMove[] = [];
  let inBook = true;
  let eco: string | undefined;
  let name: string | undefined;
  for (const fen of fensAfter) {
    if (inBook) {
      const idx = book.positions[fingerprint(positionKey(fen))];
      if (idx === undefined) inBook = false;
      else if (idx >= 0 && book.names[idx]) [eco, name] = book.names[idx];
    }
    out.push({ book: inBook, eco, name });
  }
  return out;
}
