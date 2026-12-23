// The three looks on the board. Red and blue: the square of each piece that can be taken is coloured, and one arrow
// in the same colour goes from the piece that takes it. Right after the player's own move (Safe?): a dashed red ring
// round the piece (`rings`, drawn by the board) and a red arrow from the taker, never a coloured square.
// Only the first LOOKS_SHOWN marks of each colour are drawn.
import { LOOKS_SHOWN, LOOK_LINES, type LookMark, type LookTone } from '../../simple/looks';
import type { BoardHighlight, BoardShape } from '../board/Board';

/** The marks the pages show: the first LOOKS_SHOWN of each colour, in the order given. */
export function shownLooks(marks: LookMark[]): LookMark[] {
  const count = Object.fromEntries(LOOK_LINES.map((l) => [l.tone, 0])) as Record<LookTone, number>;
  return marks.filter((m) => count[m.tone]++ < LOOKS_SHOWN);
}

const isRing = (tone: LookTone): boolean => !!LOOK_LINES.find((l) => l.tone === tone)?.ring;

export function looksShapes(marks: LookMark[]): { shapes: BoardShape[]; highlights: BoardHighlight[]; rings: string[] } {
  const shapes: BoardShape[] = [];
  const highlights: BoardHighlight[] = [];
  const rings: string[] = [];
  const squares = new Set<string>();
  const arrows = new Set<string>();
  for (const m of shownLooks(marks)) {
    const ring = isRing(m.tone);
    const brush = ring ? 'red' : m.tone === 'blue' ? 'blue' : 'red';
    if (!squares.has(m.square)) {
      squares.add(m.square);
      if (ring) rings.push(m.square);
      else highlights.push({ square: m.square, color: brush });
    }
    const key = `${m.by}${m.square}${m.tone}`;
    if (m.by && m.by !== m.square && !arrows.has(key)) {
      arrows.add(key);
      shapes.push({ orig: m.by, dest: m.square, brush });
    }
  }
  return { shapes, highlights, rings };
}
