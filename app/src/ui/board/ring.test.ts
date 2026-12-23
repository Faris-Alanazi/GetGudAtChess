// Two marks the shared board draws for the questions, read from its source (tests never load the board itself):
// - the dashed red ring round a piece (Safe?: right after the player's own move, they can take it);
// - the small round "!" of Board vision (a piece that lost its protector).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(HERE, name), 'utf8');

/** The body of the first CSS rule whose selector contains `selector`. */
function rule(css: string, selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) return '';
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
}

describe('the dashed red ring', () => {
  it('is asked for by square, and joins whatever colour the square already has', () => {
    const src = read('Board.tsx');
    expect(src).toContain('rings?: string[]');
    expect(src).toContain('hl-ring');
  });

  it('is a dashed circle in the red of the arrows, drawn over the square, never as its colour', () => {
    const css = read('core/core.css');
    const ring = rule(css, '.cc-square.hl-ring::after');
    expect(ring).toMatch(/dashed #d81e1e/);
    expect(ring).toMatch(/border-radius: 50%/);
    // a square that is also the last move keeps its last-move colour and still shows the whole ring
    expect(ring).not.toMatch(/background/);
    expect(css).not.toMatch(/square\.hl-ring\s*\{/);
  });
});

describe('the "!" sign of Board vision', () => {
  it('is a small round sign in the top-left corner: the top-right one is the move mark\'s', () => {
    expect(read('Board.tsx')).toContain('signs?: BoardSign[]');
    const sign = rule(read('board-effects.css'), '.cc-sign {');
    expect(sign).toMatch(/left:/);
    expect(sign).toMatch(/top:/);
    expect(sign).toMatch(/border-radius: 999px/);
  });
});
