// Which side the player has on the boards that come up in a talk. "You" and "they" are said by it, also in the next message, and
// every sentence of the coach is checked by it.
import type { Color } from '../../src/contracts/types';
import { addMark, posKey } from './drawing';
import type { findMistakes } from './findMistakes';
import type { CoachSessionRecord } from './session';

const MANY = 300;
export function hisSide(s: Pick<CoachSessionRecord, 'sides'>, fen: string, color: Color): void {
  const sides = (s.sides ??= {});
  sides[posKey(fen)] = color;
  const [oldest, ...more] = Object.keys(sides);
  if (more.length >= MANY) delete sides[oldest];
}

/** Costly moves from any of his games: the side he had there, and which move was bad and which was better, for the drawings. */
export function knowMistakes(s: CoachSessionRecord, rows: ReturnType<typeof findMistakes>['mistakes']): void {
  const book = (s.marks ??= {});
  for (const m of rows) {
    hisSide(s, m.fen_before, m.his_color);
    addMark(book, m.fen_before, m.he_played.san, 'bad');
    if (m.better_move) addMark(book, m.fen_before, m.better_move.san, 'good');
  }
}
