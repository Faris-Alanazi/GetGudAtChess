import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HINT_KEYS, hintKeyFor } from './keys';

const src = path.resolve(__dirname, '../..');

/** Every key the app's own code compares a key press with (e.key === 'f' ...), outside the tests and the hints. */
function keysInUse(): Set<string> {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p !== __dirname) walk(p);
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        for (const m of readFileSync(p, 'utf8').matchAll(/\bkey\s*===\s*['"]([^'"]+)['"]/g)) found.add(m[1]);
      }
    }
  };
  walk(src);
  return found;
}

describe('the hint keys', () => {
  it('B switches "Show best move" and T switches "Show threat", in either case', () => {
    expect(HINT_KEYS).toEqual({ best: 'b', threat: 't' });
    expect(hintKeyFor({ key: 'b' })).toBe('best');
    expect(hintKeyFor({ key: 'B' })).toBe('best');
    expect(hintKeyFor({ key: 't' })).toBe('threat');
    expect(hintKeyFor({ key: 'T', shiftKey: true })).toBe('threat');
  });

  it('leave Ctrl, Alt and Cmd alone (Ctrl+T opens a browser tab, Ctrl+B the bookmarks)', () => {
    expect(hintKeyFor({ key: 't', ctrlKey: true })).toBeNull();
    expect(hintKeyFor({ key: 'b', metaKey: true })).toBeNull();
    expect(hintKeyFor({ key: 'b', altKey: true })).toBeNull();
  });

  it('do nothing while the player types in a box (the coach, a position code, a game text)', () => {
    expect(hintKeyFor({ key: 'b', target: { tagName: 'INPUT' } })).toBeNull();
    expect(hintKeyFor({ key: 't', target: { tagName: 'TEXTAREA' } })).toBeNull();
    expect(hintKeyFor({ key: 't', target: { tagName: 'SELECT' } })).toBeNull();
    expect(hintKeyFor({ key: 'b', target: { tagName: 'DIV', isContentEditable: true } })).toBeNull();
    expect(hintKeyFor({ key: 'b', target: { tagName: 'BUTTON' } })).toBe('best');
  });

  it('do nothing for a key held down (no flicker), for other keys, or for a press with no key (browser autofill)', () => {
    expect(hintKeyFor({ key: 'b', repeat: true })).toBeNull();
    for (const key of ['f', 'ArrowLeft', 'Escape', 'Home', ' ', 'x']) expect(hintKeyFor({ key })).toBeNull();
    expect(hintKeyFor({ key: undefined as unknown as string })).toBeNull();
  });

  it('are free: no page of the app uses B or T for anything else', () => {
    const used = keysInUse();
    expect(used.has('f')).toBe(true); // the game page's "flip": proves the pages were read
    expect(used.has('ArrowLeft')).toBe(true);
    const clash = [...used].filter((k) => [HINT_KEYS.best, HINT_KEYS.threat].includes(k.toLowerCase()));
    expect(clash).toEqual([]);
  });
});
