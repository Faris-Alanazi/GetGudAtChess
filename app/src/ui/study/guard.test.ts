import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The study board brings the engine, Best, Threat and Why? to the practice pages, but
// only once the puzzle is finished. So nothing of it may work while `open` is false, and every page says when it opens.
const ui = path.resolve(__dirname, '..');
const text = (...p: string[]) => readFileSync(path.join(ui, ...p), 'utf8');

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

/** What stands between the brackets of a call. */
function argumentOf(source: string, call: string): string {
  const from = source.indexOf(call) + call.length;
  let depth = 1, i = from;
  for (; i < source.length && depth > 0; i++) depth += source[i] === '(' ? 1 : source[i] === ')' ? -1 : 0;
  return source.slice(from, i - 1);
}

describe('the study board keeps the answer until it is out', () => {
  it('runs no engine, no arrows, no Why? and takes no moves while locked', () => {
    const s = text('study', 'useStudy.ts');
    expect(s).toContain('const engineOn = open && engineWish;');
    expect(s).toContain('useLiveLines(engineOn ? fen : null');
    expect(s).toContain('useHintArrows({ fen, enabled: open })');
    expect(s).toContain('useHintKeys(open)');
    expect(s).toContain('const input = !open ? null :');
    expect(s).toContain('const view = open ? why.view : null;');
    expect(s).toContain('if (!open) return false;');
    expect(s).toContain("movable: open && !elsewhere ? 'both' : 'none'");
  });

  it('shows locked tiles in the same places', () => {
    const s = text('study', 'parts.tsx');
    const four = s.slice(s.indexOf('export function LockedTools'), s.indexOf('export function StudyRail'));
    for (const name of ['Engine', 'Best', 'Threat', 'Why?']) expect(four, name).toMatch(new RegExp(`<LockedTile [^\\n]*name="${name.replace('?', '\\?')}" when=\\{when\\}`));
    expect(s).toContain(') : <LockedTools when={locked} />}');
    // a locked tile takes no press
    expect(s).toMatch(/export function LockedTile[\s\S]*?<button type="button" disabled /);
    expect(s).toContain('if (!study.open) return null;');
  });

  it('every page that uses it says when it is open', () => {
    const users = ['puzzles', 'rush', 'train', 'course', 'winit', 'lesson'].flatMap((d) => filesUnder(path.join(ui, d))).filter((f) => /\buseStudy\(/.test(readFileSync(f, 'utf8')));
    expect(users.length).toBeGreaterThan(3);
    for (const f of users) {
      // one position, or one of two (`a ? {…} : {…}`): each of them says it
      const each = argumentOf(readFileSync(f, 'utf8'), 'useStudy(').split(/\n\s*\} : \{/);
      for (const one of each) expect(one, path.relative(ui, f)).toMatch(/\bopen\b/);
    }
  });
});
