import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARK_ORDER, badgeFor } from './labels';
import { STAMP, impactAt } from './stamps';

describe('stamps', () => {
  it('every move mark has its own stamp', () => {
    expect(Object.keys(STAMP).sort()).toEqual([...MARK_ORDER].sort());
  });

  it('is quick: never longer than 0.7 seconds, and it lands somewhere in the middle of that', () => {
    for (const k of MARK_ORDER) {
      expect(STAMP[k].ms).toBeGreaterThan(200);
      expect(STAMP[k].ms).toBeLessThanOrEqual(700);
      expect(STAMP[k].impact).toBeGreaterThan(0.2);
      expect(STAMP[k].impact).toBeLessThan(0.8);
      expect(impactAt(k)).toBeLessThan(STAMP[k].ms);
    }
  });

  it('keeps the loud effects for the marks that earn them', () => {
    expect(MARK_ORDER.filter((k) => STAMP[k].sparks)).toEqual(['brilliant']);
    expect(MARK_ORDER.filter((k) => STAMP[k].flash)).toEqual(['blunder']);
    expect(MARK_ORDER.filter((k) => STAMP[k].shake > 0).sort()).toEqual(['blunder', 'brilliant', 'mistake']);
    // the worse the move, the harder the hit
    expect(STAMP.blunder.shake).toBeGreaterThan(STAMP.mistake.shake);
    expect(STAMP.great.ring).toBe(2);
  });

  it('has its movement written in the style sheet, one set of keyframes per mark', () => {
    const css = readFileSync(path.join(process.cwd(), 'src/ui/board/board-effects.css'), 'utf8');
    for (const k of MARK_ORDER) {
      expect(css).toContain(`@keyframes cc-stamp-${k} `);
      expect(css).toContain(`.cc-stamp-${k} `);
    }
  });

  it('the badge of a move carries its mark, so the board knows which stamp to play', () => {
    expect(badgeFor('e4', 'best')?.effect).toBe('best');
    expect(badgeFor('e4', 'blunder')?.effect).toBe('blunder');
    expect(badgeFor('e4', 'good', 'brilliant')?.effect).toBe('brilliant');
    expect(badgeFor('e4', 'best', 'great')?.effect).toBe('great');
    expect(badgeFor('e4', 'best', null, true)?.effect).toBe('book');
    expect(badgeFor('e4', undefined)).toBeNull();
  });
});
