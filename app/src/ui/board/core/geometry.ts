// Where things are: a square and its place as seen on the screen, the square under a point, and the size of a board
// whose squares are whole screen pixels.
import type { Color } from '../../../contracts/types';

export const FILES = 'abcdefgh';
export const ALL_SQUARES: string[] = [...FILES].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => f + String(r)));

export const isLightSquare = (sq: string): boolean => (sq.charCodeAt(0) - 97 + Number(sq[1]) - 1) % 2 === 1;

/** The column (0 is the left one) and row (0 is the top one) of a square, for the side that is at the bottom. */
export function cellOf(sq: string, orientation: Color): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return orientation === 'white' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function squareOf(col: number, row: number, orientation: Color): string | null {
  if (!(col >= 0 && col < 8 && row >= 0 && row < 8)) return null;
  return orientation === 'white' ? FILES[col] + String(8 - row) : FILES[7 - col] + String(row + 1);
}

/** The square under a point of the screen; null beside the board. `box` is where the drawn board stands. */
export function squareUnder(x: number, y: number, box: { left: number; top: number; width: number; height: number }, orientation: Color): string | null {
  if (!(box.width > 0 && box.height > 0)) return null;
  return squareOf(Math.floor(((x - box.left) / box.width) * 8), Math.floor(((y - box.top) / box.height) * 8), orientation);
}

/** Where a square's cell lies on the drawn board, in parts of the board: right for a layer of any size over it. */
export function cellStyle(sq: string, orientation: Color): { left: string; top: string } {
  const { col, row } = cellOf(sq, orientation);
  return { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
}

/** Moves a piece from the top left corner to its square, in steps of its own size: right for a board of any size. */
export function shiftOf(sq: string, orientation: Color): string {
  const { col, row } = cellOf(sq, orientation);
  return `translate(${col * 100}%, ${row * 100}%)`;
}

/** A browser counts lengths in 1/64 of a screen pixel and drops what is left over: a hair more, so none of ours ends up short. */
const HAIR = 1 / 200;

/**
 * How much of a room (in pixels of the page) the largest board takes whose squares are whole screen pixels. The frame gives
 * its board exactly this much, so the score bar, the names and the panel beside it end where the board ends.
 * `zoom`: screen pixels per pixel of the page, 1.5 when the page is shown at 150%.
 */
export function wholeSquares(room: number, zoom: number): number {
  // a room of exactly eight squares may be counted 1/64 pixel short: that must not cost a whole step
  const cell = Math.floor((room * zoom) / 8 + 0.01);
  return cell > 0 ? (cell * 8) / zoom : 0;
}

/** The size of the board that is drawn in a room. */
export function boardSize(room: number, zoom: number): number {
  const whole = wholeSquares(room, zoom);
  return whole && whole + HAIR / zoom;
}
