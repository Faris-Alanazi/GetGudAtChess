import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The notation page is a plain drill: no B or T arrows, no three-question colours, and no square names.
// (src/why/guard.test.ts already keeps the Why button off every training page, this one too.)
const dir = __dirname;
const files = readdirSync(dir).filter((f) => f.endsWith('.tsx'));
const all = files.map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');

describe('the notation page stays plain', () => {
  it('uses no hint arrows, no look colours and no board tools', () => {
    // the board frame's left column holds only the drill's own side buttons (RailButton): no square names, no pen
    for (const bad of ['/hints/', '<BoardTools', 'LOOK_DOT', 'LOOK_NAMES', 'simple/looks', 'useHints']) {
      expect(all, bad).not.toContain(bad);
    }
  });
  it('hides the square names on its boards', () => {
    expect(readFileSync(path.join(dir, 'notation.css'), 'utf8')).toMatch(/\.nt-board \.cc-names/);
    expect(all.match(/<(TapBoard|Board)\b/g)?.length).toBe(all.match(/nt-board/g)?.length);
  });
  it('is on the Train page and has its route', () => {
    const src = path.resolve(dir, '../../..');
    expect(readFileSync(path.join(src, 'App.tsx'), 'utf8')).toContain('path="/train/notation"');
    expect(readFileSync(path.join(src, 'ui/train/TrainHub.tsx'), 'utf8')).toContain("to: '/train/notation'");
  });
});
