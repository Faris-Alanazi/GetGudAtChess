import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// "Why?" gives the answer away, like the hints. It belongs after a game (review, /board, /play once the game is over)
// and after a puzzle: the practice pages reach it only through the study board (ui/study), which keeps it locked until
// the answer is out (ui/study/guard.test.ts).
const ui = path.resolve(__dirname, '../ui');
const PRACTICE = ['train', 'course', 'puzzles', 'winit'];

/** Does this source text use "Why?" (any import from src/why) or show the word on screen? */
const usesWhy = (text: string) =>
  /from\s+['"][^'"]*(?<!core)\/why(?:\/[^'"]*)?['"]/.test(text) || /import\(\s*['"][^'"]*(?<!core)\/why\b/.test(text) || />\s*Why\?\s*</.test(text) || /['"`]Why\?['"`]/.test(text);

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('"Why?" shows on a practice page only through the study board', () => {
  it('the check recognises a page that uses it (and one that does not)', () => {
    expect(usesWhy("import { explainWhy } from '../../why/why';")).toBe(true);
    expect(usesWhy("const m = await import('../why/why');")).toBe(true);
    expect(usesWhy('<button>Why?</button>')).toBe(true);
    expect(usesWhy("label: 'Why?'")).toBe(true);
    expect(usesWhy("import { explainMove } from '../../core/why';")).toBe(false);
    expect(usesWhy("const w = await import('../../core/why');")).toBe(false);
    expect(usesWhy("import { usePen } from '../board/pen';")).toBe(false);
  });

  it('no file of the practice pages uses it', () => {
    for (const d of PRACTICE) expect(existsSync(path.join(ui, d)), d).toBe(true);
    const files = PRACTICE.flatMap((d) => filesUnder(path.join(ui, d)));
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((f) => usesWhy(readFileSync(f, 'utf8'))).map((f) => path.relative(ui, f).replace(/\\/g, '/'));
    expect(offenders).toEqual([]);
  });
});
