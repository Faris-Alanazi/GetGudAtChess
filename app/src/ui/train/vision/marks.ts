// What the board shows for board vision: his answer once checked (found, missed, tapped by mistake), and on the game
// pages what the last move changed, in the colours of the questions (changeShapes).
import type { Color, VisionLook } from '../../../contracts/types';
import { answerOf, coveredTail, pictureWords, punishOf, type Picture, type PictureLine } from '../../../core';
import type { BoardShape } from '../../board/Board';

/** The "Board vision" switch on the game pages: what its colours mean, in the words of the questions. */
export const VISION_TITLE = 'What the last move changed. Red is Threat?: what their move attacks, and what of mine they can take. '
  + 'Blue is Chance?: what my move attacks, and what of theirs I can take. '
  + 'A red ring is Safe?: what of mine they can take right after my move. A small ! marks a piece that lost its protector.';

// ---------- the game pages: what the last move changed ----------

/** A small round "!" in a corner of a square: the piece there lost its protector. Never a ring, never green. */
export interface ChangeBadge { square: string; tone: 'red' | 'blue'; text: '!' }

/** The colour of a side's piece: red for the viewer's own (Threat?), blue for the other side's (Chance?). */
const sideTone = (color: Color, viewer: Color): 'red' | 'blue' => (color === viewer ? 'red' : 'blue');

/**
 * A piece of the viewer's that can be taken right after the viewer's own move: Safe?. It gets the dashed red ring,
 * the same mark as the Colours switch for the same fact, never a red square.
 */
const ringed = (p: Picture, color: Color, viewer: Color): boolean => p.mover === viewer && color === viewer;

/**
 * What the last move changed, seen by `viewer`, in the colours of the questions:
 * - attacks: arrows from the moved piece (or the piece it uncovered) to what it now attacks, red after their move
 *   (Threat?), blue after the viewer's own (Chance?);
 * - danger: the square of a piece that can be taken, red when it is the viewer's, blue when it is the other side's;
 *   right after the viewer's own move the viewer's piece gets the dashed red ring instead (`rings`, drawn by the board);
 * - protection: only a piece that lost its protector, as a "!" badge in its owner's colour (`badges`, drawn by the
 *   board). Protection gained is left out here; the practice still asks for it.
 */
export function changeShapes(p: Picture, viewer: Color, looks: VisionLook[]): { shapes: BoardShape[]; badges: ChangeBadge[]; rings: string[] } {
  const shapes: BoardShape[] = [];
  const rings: string[] = [];
  if (looks.includes('attacks')) {
    const brush = p.mover === viewer ? 'blue' : 'red';
    for (const a of p.attacks) shapes.push({ orig: a.from, dest: a.square, brush });
  }
  if (looks.includes('danger')) {
    for (const d of p.danger) {
      if (ringed(p, d.color, viewer)) rings.push(d.square);
      else shapes.push({ orig: d.square, brush: sideTone(d.color, viewer) });
    }
  }
  const badges = looks.includes('protection')
    ? p.protection.filter((c) => c.now === 'unprotected').map((c) => ({ square: c.square, tone: sideTone(c.color, viewer), text: '!' as const }))
    : [];
  return { shapes, badges, rings };
}

/** One entry of the legend under the board. */
export interface LegendItem { mark: 'arrow' | 'ring' | 'square' | 'badge'; tone: 'red' | 'blue'; text: string }

/** The legend under the board on the game pages: only what changeShapes draws for this move, in this order. */
export function changeLegend(p: Picture, viewer: Color, looks: VisionLook[]): LegendItem[] {
  const { shapes, badges, rings } = changeShapes(p, viewer, looks);
  const squares = shapes.filter((s) => !s.dest);
  const mine = p.mover === viewer;
  const out: LegendItem[] = [];
  if (shapes.some((s) => s.dest)) out.push({ mark: 'arrow', tone: mine ? 'blue' : 'red', text: mine ? 'my move attacks' : 'their move attacks' });
  if (rings.length) out.push({ mark: 'ring', tone: 'red', text: 'mine they can take after my move (Safe?)' });
  if (squares.some((s) => s.brush === 'red')) out.push({ mark: 'square', tone: 'red', text: 'mine they can take' });
  if (squares.some((s) => s.brush === 'blue')) out.push({ mark: 'square', tone: 'blue', text: 'theirs I can take' });
  if (badges.some((b) => b.tone === 'red')) out.push({ mark: 'badge', tone: 'red', text: 'mine lost its protector' });
  if (badges.some((b) => b.tone === 'blue')) out.push({ mark: 'badge', tone: 'blue', text: 'theirs lost its protector' });
  return out;
}

// ---------- the practice: the player's answer ----------

export interface Checked {
  look: VisionLook;
  answer: string[];
  picked: string[];
  found: string[];
  missed: string[];
  wrong: string[];
}

export function checkAnswer(p: Picture, look: VisionLook, picked: string[]): Checked {
  const answer = answerOf(p, look);
  const set = new Set(picked);
  return {
    look, answer, picked,
    found: answer.filter((s) => set.has(s)),
    missed: answer.filter((s) => !set.has(s)),
    wrong: picked.filter((s) => !answer.includes(s)).sort(),
  };
}

/** The board once an answer is checked: green found, yellow missed, red tapped by mistake; and the look's arrows. */
export function checkedShapes(p: Picture, c: Checked): BoardShape[] {
  const out: BoardShape[] = [];
  if (c.look === 'attacks') for (const a of p.attacks) out.push({ orig: a.from, dest: a.square, brush: 'blue' });
  if (c.look === 'danger') {
    for (const d of p.danger) {
      out.push({ orig: d.by, dest: d.square, brush: 'red' });
      // what punishes taking back (the bishop that takes the queen once the pinned knight moves)
      const punish = punishOf(d);
      if (punish) out.push({ orig: punish.from, dest: punish.to, brush: 'yellow' });
    }
  }
  if (c.look === 'protection') {
    for (const x of p.protection) if (x.now === 'protected' && x.protector) out.push({ orig: x.protector, dest: x.square, brush: 'green' });
  }
  for (const s of c.found) out.push({ orig: s, brush: 'green', label: '✓' });
  for (const s of c.missed) out.push({ orig: s, brush: 'yellow', label: '!' });
  for (const s of c.wrong) out.push({ orig: s, brush: 'red', label: '✗' });
  return out;
}

/** Why a tapped piece is not an answer to this look: the end of a sentence that starts with the piece's name. */
export function whyNot(p: Picture, look: VisionLook, square: string, viewer: Color): string {
  const king = /k/i.test(pieceLetter(p.fenAfter, square) ?? '');
  if (look === 'attacks') {
    if (pieceLetter(p.fenAfter, square) && isMover(p, square)) return 'it is one of the pieces of the side that moved.';
    return 'the move does not attack it.';
  }
  if (look === 'danger') {
    if (king) return 'a king can never be taken, so it is never in danger. When it is attacked, that is check.';
    const c = p.covered.find((x) => x.square === square);
    if (c) return coveredTail(c, p, viewer);
    return 'nothing can take it right now.';
  }
  if (king) return 'a king can never be taken, so it is never protected or unprotected.';
  return 'its protection did not change with this move.';
}

function isMover(p: Picture, square: string): boolean {
  const ch = pieceLetter(p.fenAfter, square);
  if (!ch) return false;
  return (ch === ch.toUpperCase()) === (p.mover === 'white');
}

function pieceLetter(fen: string, square: string): string | undefined {
  const rows = fen.split(' ')[0].split('/');
  const r = 8 - Number(square[1]);
  const f = square.charCodeAt(0) - 97;
  let col = 0;
  for (const ch of rows[r] ?? '') {
    if (ch >= '1' && ch <= '8') {
      col += Number(ch);
      continue;
    }
    if (col === f) return ch;
    col++;
  }
  return undefined;
}

/** True when a square of the position holds a piece. */
export const hasPiece = (fen: string, square: string): boolean => pieceLetter(fen, square) !== undefined;

/** The sentences of one look, in board order. */
export function lookLines(p: Picture, look: VisionLook, viewer: Color): PictureLine[] {
  return pictureWords(p, viewer).filter((l) => l.look === look);
}
