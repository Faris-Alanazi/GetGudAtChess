import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { PEN_COLOURS, usePen } from './pen';

const root = path.resolve(__dirname, '../../..');
const ui = path.join(root, 'src', 'ui');

/** Every page file under src/ui (no tests), as [path from src/ui with forward slashes, text]. */
function screens(): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx$/.test(e.name)) out.push([path.relative(ui, p).replace(/\\/g, '/'), readFileSync(p, 'utf8')]);
    }
  };
  walk(ui);
  return out;
}

describe('the pen: one drawing switch for every board', () => {
  beforeEach(() => usePen.setState({ on: false, brush: 'red', wipe: 0 }));

  it('starts off, in red', () => {
    expect(usePen.getState().on).toBe(false);
    expect(usePen.getState().brush).toBe('red');
  });

  it('is switched on and off', () => {
    usePen.getState().set(true);
    expect(usePen.getState().on).toBe(true);
    usePen.getState().set(false);
    expect(usePen.getState().on).toBe(false);
  });

  it('keeps the colour that was picked', () => {
    usePen.getState().setBrush('blue');
    expect(usePen.getState().brush).toBe('blue');
  });

  it('clear raises the number every board watches, so all drawings go', () => {
    usePen.getState().clear();
    usePen.getState().clear();
    expect(usePen.getState().wipe).toBe(2);
  });

  it('offers colours that show on a green board (no yellow: that is the last-move colour)', () => {
    expect(PEN_COLOURS).toEqual(['red', 'blue', 'orange', 'green']);
  });
});

describe('drawing works on every board', () => {
  it('no screen can switch drawing off', () => {
    // The board once had a switch for this, and five screens (the puzzle rush among them) used it.
    const offenders = screens().filter(([, text]) => /\ballowDrawing\b/.test(text)).map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('every screen with a board to work on shows the board tools (the pen)', () => {
    // Small boards that only show a position have no row of tools; the right mouse button still draws on them.
    // A picture (<Board picture ...>, the openings library, the list on "Win it") has nothing to draw on at all.
    const SHOW_ONLY = [
      'board/Board.tsx', 'train/TapBoard.tsx', 'course/parts.tsx', 'evaluation/parts.tsx', 'settings/SettingsPage.tsx',
      // the notation drill never shows square names, so its boards have no tool row on purpose
      'train/notation/FindSquare.tsx', 'train/notation/PlayMove.tsx',
    ];
    const missing = screens()
      .filter(([file, text]) => /<(Board|TapBoard)\b(?! picture\b)/.test(text) && !SHOW_ONLY.includes(file) && !/<(BoardTools|StudyRail)\b/.test(text))
      .map(([file]) => file);
    expect(missing).toEqual([]);
  });
});
