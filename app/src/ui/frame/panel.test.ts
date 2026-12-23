// One panel beside the board.
// Every page in the board frame builds its right side with SidePanel and takes its buttons from there, so a border, a
// gap or a button can only be changed in one place.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ui = path.resolve(__dirname, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? files(p) : /\.tsx$/.test(e.name) ? [p] : [];
});
const name = (f: string) => path.relative(ui, f).replaceAll('\\', '/');
const all = files(ui).map((f) => ({ name: name(f), text: readFileSync(f, 'utf8') }));

/** A panel built by hand: the attribute the tests and the pages find the panel by, outside SidePanel. */
const ownPanel = (t: string) => /<div data-side className=/.test(t);
/** The panels' buttons copied into a page. */
const ownButtons = (t: string) => /'(?:inline-)?flex h-[89] [^']*rounded-lg [^']*bg-(?:raised|accent)[^']*'/.test(t) && !/export const PANEL_STEP/.test(t);

describe('the panel beside the board', () => {
  it('is SidePanel on every page', () => {
    const own = all.filter((f) => f.name !== 'frame/SidePanel.tsx' && ownPanel(f.text)).map((f) => f.name).sort();
    expect(own).toEqual([]);
  });

  it('gives the buttons to the pages of the review, the analysis board, the puzzles, Notation and "Add a game"', () => {
    for (const n of ['games/GameView.tsx', 'boardlab/BoardLabPage.tsx', 'puzzles/ItemBoard.tsx', 'puzzles/panel.tsx', 'train/notation/NotationPage.tsx', 'games/add/AddBoardPage.tsx', 'study/parts.tsx', 'lesson/LessonView.tsx', 'play/PlayPage.tsx']) {
      const t = all.find((f) => f.name === n)!.text;
      expect(ownButtons(t), n).toBe(false);
      expect(t, n).toMatch(/from '(?:\.\.\/)+frame\/SidePanel'/);
    }
  });

  // no empty hole in the middle of the panel, and nothing in it that nobody needs
  it('ends where its words end: the list of moves is as long as its moves, and is not there without any', () => {
    const list = all.find((f) => f.name === 'frame/MovesPart.tsx')!.text;
    expect(list).toContain('if (rows === 0 && !head) return null;');
    expect(all.filter((f) => /No moves yet/.test(f.text)).map((f) => f.name)).toEqual([]);
    // every page takes the list from there: no list of its own with a room of its own
    expect(all.filter((f) => /<MoveStrip\b/.test(f.text)).map((f) => f.name)).toEqual(['frame/MovesPart.tsx']);
  });

  it('says what the engine\'s numbers mean only in the engine\'s settings', () => {
    expect(all.filter((f) => /What do these numbers mean|ScoreHelp/.test(f.text)).map((f) => f.name)).toEqual([]);
    expect(all.find((f) => f.name === 'games/review/parts.tsx')!.text).toMatch(/\{open && \([\s\S]*data-score-help[\s\S]*the room of all rows/);
  });

  it('has step buttons only where he may step: no bar of four grey buttons', () => {
    const study = all.find((f) => f.name === 'study/parts.tsx')!.text;
    expect(study).toContain('if (!study.open) return own;');
    // the pages that study a position take the whole bar from there
    for (const n of ['puzzles/ItemBoard.tsx', 'winit/WinGame.tsx', 'lesson/LessonView.tsx', 'course/Learn.tsx', 'course/Practice.tsx', 'course/Traps.tsx']) {
      const t = all.find((f) => f.name === n)!.text;
      expect(t, n).toMatch(/studyBar\((?:\w+\.)?study\b/);
      expect(t, n).not.toContain('<StepButtons');
    }
  });

  it('uses the same four step buttons wherever moves are stepped through', () => {
    const own = all.filter((f) => f.name !== 'frame/StepButtons.tsx' && /<ChevronFirst/.test(f.text)).map((f) => f.name);
    expect(own).toEqual([]);
  });
});
