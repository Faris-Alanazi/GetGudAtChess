import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The hints give answers away. The practice pages ask the player to find the move or the threat themselves, so they
// never use them on their own: the puzzles, the mistakes, board vision, the openings, "Win it" (/train/...). Once the
// answer is out they show them through the study board (ui/study), which locks every tool until then (ui/study/guard.test.ts).
const ui = path.resolve(__dirname, '..');
const PRACTICE = ['train', 'course', 'puzzles', 'winit', 'lesson'];

/** Does this source text use the hints (any import from the hints folder)? */
// "Why?" (ui/why, src/why) gives answers away too, so it counts as a hint here (core/why, the move card's "Show me why", does not).
const usesHints = (text: string) => /from\s+['"][^'"]*(?<!core)\/(?:hints|why)(?:\/[^'"]*)?['"]/.test(text) || /import\(\s*['"][^'"]*(?<!core)\/(?:hints|why)\b/.test(text);

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('the practice pages never show the hints', () => {
  it('the check recognises a page that uses them (and one that does not)', () => {
    expect(usesHints("import { HintToggles } from '../hints';")).toBe(true);
    expect(usesHints("import { useHints } from '../../hints/store';")).toBe(true);
    expect(usesHints("const m = await import('../hints/engine');")).toBe(true);
    expect(usesHints("import { usePen } from '../board/pen';")).toBe(false);
    expect(usesHints("import { HINT_LEVELS } from './hintLevels';")).toBe(false);
    expect(usesHints("import { useWhy } from '../why/useWhy';")).toBe(true);
    expect(usesHints("import { explainMove } from '../../core/why';")).toBe(false);
    expect(usesHints("import { useStudy } from '../study';")).toBe(false);
  });

  it('no file of the practice pages uses them', () => {
    for (const d of PRACTICE) expect(existsSync(path.join(ui, d)), d).toBe(true);
    const files = PRACTICE.flatMap((d) => filesUnder(path.join(ui, d)));
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((f) => usesHints(readFileSync(f, 'utf8'))).map((f) => path.relative(ui, f).replace(/\\/g, '/'));
    expect(offenders).toEqual([]);
  });
});
