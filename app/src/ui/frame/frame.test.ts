import { describe, expect, it } from 'vitest';
import { BAR_H, frameFits, frameSizes } from './BoardFrame';

// The shared board frame sizes the board for every page that uses it (the review, the openings course), from the
// frame's width and the window's height alone: so the board is the same size on all of them.
const MARGIN = 8;
/** Rail 52 + score bar 40 + the three gaps 6, 6 and 10. */
const TOOLS = 114;
/** The height the window leaves for the board. */
const room = (h: number) => h - 2 * BAR_H - 2 * MARGIN;
/** The largest number up to `n` that is eight squares of whole pixels. */
const eights = (n: number) => n - (n % 8);

describe('the board frame', () => {
  it('makes the board as tall as the window allows, and the panel takes the rest of the width (no empty band)', () => {
    // 1920 × 1080 and 1366 × 768 with the app's side bar (192 px), and a browser window 960 tall
    for (const [w, h] of [[1920 - 192 - 2 * MARGIN, 1080], [1366 - 192 - 2 * MARGIN, 768], [1920 - 192 - 2 * MARGIN, 960]]) {
      const { board, side } = frameSizes(w, h);
      expect(board, `${w}×${h}`).toBe(eights(room(h)));
      expect(TOOLS + board + side, `${w}×${h}`).toBe(w);
    }
  });

  it('gives every square whole screen pixels, so the score bar, the names and the panel end where the board ends', () => {
    // the page at 100%, 110%, 125%, 150% and on a phone; a window 843 tall leaves 767
    for (const zoom of [1, 1.1, 1.25, 1.5, 2.625]) {
      for (const h of [720, 843, 900, 1080]) {
        const { board } = frameSizes(1500, h, zoom);
        const square = (board * zoom) / 8;
        expect(square, `${h} at ${zoom}`).toBeCloseTo(Math.round(square), 6);
        expect(board).toBeLessThanOrEqual(room(h) + 0.1);
        expect(room(h) - board, `${h} at ${zoom}`).toBeLessThan(8 / zoom);
      }
    }
    expect(frameSizes(1500, 843, 1.5).board).toBeCloseTo(762.67, 2);
  });

  it('keeps the panel at least 340 wide (the board gives way) and at most 760 (the frame is then centred)', () => {
    // 1000 less the tools and 340 leaves 546: a board of 544, and the 2 left over go to the panel
    expect(frameSizes(1000, 1080)).toEqual({ board: 544, side: 342, evalW: 40 });
    const wide = frameSizes(3000, 1440);
    expect(wide.side).toBe(760);
    expect(wide.board).toBe(eights(room(1440)));
  });

  it('never makes the frame wider than the space it has', () => {
    for (const w of [700, 900, 1158, 1712, 2400]) {
      for (const h of [600, 768, 900, 1080, 1440]) {
        for (const zoom of [1, 1.1, 1.25, 1.5]) {
          const s = frameSizes(w, h, zoom);
          if (w >= TOOLS + 280 + 340) expect(frameFits(w, s), `${w}×${h} at ${zoom}`).toBe(true);
        }
      }
    }
  });
});

describe('the score bar in the frame', () => {
  it('is 40 px wide, and 32 px in a phone-sized frame (narrower than 600 px)', () => {
    expect(frameSizes(1712, 1080).evalW).toBe(40);
    expect(frameSizes(600, 900).evalW).toBe(40);
    expect(frameSizes(599, 900).evalW).toBe(32);
    expect(frameSizes(374, 800).evalW).toBe(32);
  });

  it('fits its row on a computer screen; on a phone it does not, and the row then scrolls sideways from the left edge', () => {
    // inside the margin: a 1000 px frame, 1366 and 1920 wide windows less the side bar, full screen at 1440
    for (const w of [1000, 1366 - 192 - 2 * MARGIN, 1920 - 192 - 2 * MARGIN, 1440 - 2 * MARGIN]) {
      expect(frameFits(w, frameSizes(w, 900))).toBe(true);
    }
    // a phone 390 wide: the rail, the score bar and the 280 px board still fit (384 px); the panel does not
    expect(frameFits(390 - 2 * MARGIN, frameSizes(390 - 2 * MARGIN, 844))).toBe(false);
  });
});
