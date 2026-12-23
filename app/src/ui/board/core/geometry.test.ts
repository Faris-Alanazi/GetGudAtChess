import { describe, expect, it } from 'vitest';
import { ALL_SQUARES, boardSize, cellOf, cellStyle, isLightSquare, shiftOf, squareOf, squareUnder } from './geometry';

describe('a square and its place on the screen', () => {
  it('a1 is bottom left for White and top right for Black', () => {
    expect(cellOf('a1', 'white')).toEqual({ col: 0, row: 7 });
    expect(cellOf('h8', 'white')).toEqual({ col: 7, row: 0 });
    expect(cellOf('a1', 'black')).toEqual({ col: 7, row: 0 });
    expect(cellOf('e4', 'white')).toEqual({ col: 4, row: 4 });
    expect(cellOf('e4', 'black')).toEqual({ col: 3, row: 3 });
  });

  it('there and back again for all 64 squares and both sides', () => {
    expect(new Set(ALL_SQUARES).size).toBe(64);
    for (const side of ['white', 'black'] as const) {
      for (const sq of ALL_SQUARES) {
        const { col, row } = cellOf(sq, side);
        expect(squareOf(col, row, side)).toBe(sq);
      }
    }
  });

  it('beside the board there is no square', () => {
    for (const [c, r] of [[-1, 0], [8, 0], [0, -1], [0, 8]]) expect(squareOf(c, r, 'white')).toBeNull();
  });

  it('moves a piece there in steps of its own size, so the size of the board does not matter', () => {
    expect(shiftOf('a8', 'white')).toBe('translate(0%, 0%)');
    expect(shiftOf('e2', 'white')).toBe('translate(400%, 600%)');
    expect(shiftOf('e2', 'black')).toBe('translate(300%, 100%)');
  });

  it('the cell of a square, for the layers over the board', () => {
    expect(cellStyle('a8', 'white')).toEqual({ left: '0%', top: '0%' });
    expect(cellStyle('d4', 'white')).toEqual({ left: '37.5%', top: '50%' });
    expect(cellStyle('d4', 'black')).toEqual({ left: '50%', top: '37.5%' });
  });

  it('a1 is dark, h1 is light', () => {
    expect(['a1', 'h1', 'a8', 'h8', 'e4', 'd4'].map(isLightSquare)).toEqual([false, true, true, false, true, false]);
  });
});

describe('the square under a point of the screen', () => {
  const box = { left: 100, top: 40, width: 400, height: 400 };

  it('finds it for both sides', () => {
    expect(squareUnder(125, 65, box, 'white')).toBe('a8');
    expect(squareUnder(125, 65, box, 'black')).toBe('h1');
    expect(squareUnder(325, 265, box, 'white')).toBe('e4');
    expect(squareUnder(325, 265, box, 'black')).toBe('d5');
  });

  it('the first pixel of the board belongs to it, the first one after it does not', () => {
    expect(squareUnder(100, 40, box, 'white')).toBe('a8');
    expect(squareUnder(499.9, 439.9, box, 'white')).toBe('h1');
    expect(squareUnder(500, 200, box, 'white')).toBeNull();
    expect(squareUnder(200, 440, box, 'white')).toBeNull();
    expect(squareUnder(99.9, 200, box, 'white')).toBeNull();
    expect(squareUnder(200, 39.9, box, 'white')).toBeNull();
  });

  it('a board that is not drawn yet has no squares', () => {
    expect(squareUnder(0, 0, { left: 0, top: 0, width: 0, height: 0 }, 'white')).toBeNull();
  });
});

describe('the size of a board whose squares are whole screen pixels', () => {
  /** What the browser makes of a length: it counts in 1/64 of a screen pixel and forgets the rest. */
  const drawn = (cssPx: number, zoom: number) => Math.floor(Math.fround(Math.fround(cssPx) * zoom) * 64) / 64;

  for (const zoom of [1, 1.1, 1.25, 1.5, 1.75, 2, 0.9, 0.8, 0.67]) {
    it(`at ${zoom * 100}%: eight equal squares, never wider than the room, never a whole step too small`, () => {
      for (let room = 60; room <= 1400; room += 0.75) {
        const real = drawn(boardSize(room, zoom), zoom);
        expect(real % 8, `${room} at ${zoom}`).toBe(0);
        // the browser may count a room 1/64 pixel short: that must not cost a whole step
        expect(real).toBeLessThanOrEqual(room * zoom + 0.1);
        expect(real).toBeGreaterThan(room * zoom - 8);
      }
    });
  }

  it('his window: 767 pixels of room at 150% are 143 screen pixels a square', () => {
    expect(boardSize(767, 1.5) * 1.5).toBeCloseTo(8 * 143, 1);
  });

  it('takes the whole room when it is a whole number of squares, also when the browser counts it a hair short', () => {
    expect(boardSize(800, 1)).toBeCloseTo(800, 1);
    expect(boardSize(176, 1.5)).toBeCloseTo(176, 1);
    expect(boardSize(176 - 1 / 64, 1.5)).toBeCloseTo(176, 1);
  });

  it('no room, no board', () => {
    expect(boardSize(0, 1.5)).toBe(0);
    expect(boardSize(Number.NaN, 1)).toBe(0);
  });
});
