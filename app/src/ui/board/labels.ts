import type { MoveLabel } from '../../contracts/types';

export type Special = 'brilliant' | 'great';
/** Every kind of move mark: the engine's labels, the two special ones, and "book" (a known opening move). */
export type MarkKey = MoveLabel | Special | 'book';
export type MarkIcon = 'star' | 'thumb' | 'check' | 'cross' | 'book';

export interface MarkInfo {
  key: MarkKey;
  name: string;
  /** Plain-text mark, for places that cannot show an icon. */
  mark: string;
  /** The icon shown instead of the text mark (see MarkGlyph). */
  icon?: MarkIcon;
  /** Each mark has its own colour, so no two marks look alike. */
  color: string;
  /** Colour of the glyph drawn on top of `color`. */
  fg: string;
  /** One plain sentence: what this mark means. */
  help: string;
}

const DARK = '#14200a';

export const LABEL_INFO: Record<MoveLabel, MarkInfo> = {
  best: { key: 'best', name: 'Best move', mark: '★', icon: 'star', color: '#27a84a', fg: '#fff', help: 'The engine\'s first choice.' },
  excellent: { key: 'excellent', name: 'Excellent', mark: '✓✓', icon: 'thumb', color: '#a4cf3a', fg: DARK, help: 'Almost as strong as the best move.' },
  good: { key: 'good', name: 'Good', mark: '✓', icon: 'check', color: '#7f9e99', fg: '#fff', help: 'A fine move. A slightly better one was there.' },
  inaccuracy: { key: 'inaccuracy', name: 'Inaccuracy', mark: '?!', color: '#f4c22b', fg: DARK, help: 'A small slip. It gives away a little.' },
  mistake: { key: 'mistake', name: 'Mistake', mark: '?', color: '#f0892a', fg: '#fff', help: 'It gives away a clear part of your chances.' },
  blunder: { key: 'blunder', name: 'Blunder', mark: '??', color: '#e5484d', fg: '#fff', help: 'A big mistake. It gives away a lot.' },
  miss: { key: 'miss', name: 'Missed chance', mark: '✕', icon: 'cross', color: '#a66de8', fg: '#fff', help: 'A forced mate, or a winning chance, was there, and this move lets it go.' },
};

export const SPECIAL_INFO: Record<Special, MarkInfo> = {
  brilliant: { key: 'brilliant', name: 'Brilliant', mark: '!!', color: '#12b5ac', fg: '#fff', help: 'A real sacrifice that works. Very hard to find.' },
  great: { key: 'great', name: 'Great move', mark: '!', color: '#3d8ef0', fg: '#fff', help: 'The only move that keeps the game, or the move that turns it.' },
};

/** A move from opening theory: a position that players have reached many times and that has a name. */
export const BOOK_INFO: MarkInfo = {
  key: 'book', name: 'Book', mark: 'B', icon: 'book', color: '#a8845a', fg: '#fff', help: 'A known opening move, straight from the book of openings.',
};

/** Every mark, best first: for legends and counts. */
export const MARK_ORDER: MarkKey[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function infoOf(key: MarkKey): MarkInfo {
  if (key === 'book') return BOOK_INFO;
  return key === 'brilliant' || key === 'great' ? SPECIAL_INFO[key] : LABEL_INFO[key];
}

/** What to show for a move: a book move is shown as book; otherwise a special mark wins over the plain label. */
export function markInfo(label?: MoveLabel, special?: Special | null, book?: boolean): MarkInfo | undefined {
  if (book) return BOOK_INFO;
  if (special) return SPECIAL_INFO[special];
  return label ? LABEL_INFO[label] : undefined;
}

/** The coloured square for a move's destination: the colour of its mark. */
export function squareColorFor(label?: MoveLabel, special?: Special | null, book?: boolean): MarkKey | undefined {
  return markInfo(label, special, book)?.key;
}

/** The corner badge for a move, ready for the Board's `badge`. */
export function badgeFor(square: string, label?: MoveLabel, special?: Special | null, book?: boolean) {
  const mi = markInfo(label, special, book);
  if (!mi) return null;
  return {
    square,
    text: mi.mark,
    icon: mi.icon,
    color: mi.color,
    fg: mi.fg,
    /** every mark lands on its square like a stamp, each in its own way (stamps.ts) */
    effect: mi.key,
  };
}

/** CSS variables (--m-best ...) so the board's square colours come from this one list. */
export function markVars(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of MARK_ORDER) out[`--m-${k}`] = infoOf(k).color;
  return out;
}
