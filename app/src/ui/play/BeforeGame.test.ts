// The page before a game: as wide as every other page, and only one coach.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { KIND_NAME } from './paused';

const read = (f: string) => readFileSync(path.join(__dirname, f), 'utf8');
/** The text without its comments: what the page does and says. */
const code = (f: string) => read(f).replace(/\{?\/\*[\s\S]*?\*\/\}?/g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the page before a game', () => {
  it('is as wide as Train: the same frame, and no part with a width of its own', () => {
    expect(code('PlayPage.tsx').match(/<Page\b[^>]*>/g)).toEqual(['<Page title="Play" subtitle="A game against the computer.">']);
    expect(code('BeforeGame.tsx')).not.toMatch(/max-w-/);
  });

  it('offers two kinds of game, side by side', () => {
    expect(Object.values(KIND_NAME)).toEqual(['Normal game', 'With the coach']);
    expect(code('BeforeGame.tsx')).toMatch(/className="grid gap-3 sm:grid-cols-2" role="radiogroup"/);
  });

  it('knows one coach: "AI coach" is said nowhere in Play', () => {
    const files = readdirSync(__dirname).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f));
    expect(files.length).toBeGreaterThan(8);
    expect(files.filter((f) => /AI coach|CoachPanel/.test(code(f)))).toEqual([]);
  });
});
