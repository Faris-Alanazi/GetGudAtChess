// The colours on the board: red and blue squares, and right after the player's own move a dashed red ring.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { LookMark } from '../../simple/looks';
import { looksShapes, shownLooks } from './looksOnBoard';

const UI = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(UI, rel), 'utf8');

const mark = (tone: LookMark['tone'], square: string, by: string, gain = 3): LookMark => ({ tone, square, by, gain, text: '' });

describe('the colours on the board', () => {
  it('red and blue: the square in its colour and an arrow from the piece that takes it', () => {
    expect(looksShapes([mark('red', 'd4', 'c5'), mark('blue', 'e6', 'd4')])).toEqual({
      shapes: [{ orig: 'c5', dest: 'd4', brush: 'red' }, { orig: 'd4', dest: 'e6', brush: 'blue' }],
      highlights: [{ square: 'd4', color: 'red' }, { square: 'e6', color: 'blue' }],
      rings: [],
    });
  });

  it('after my own move (Safe?): a dashed red ring round the piece, no coloured square, and a red arrow from the taker', () => {
    expect(looksShapes([mark('ring', 'd4', 'c5')])).toEqual({
      shapes: [{ orig: 'c5', dest: 'd4', brush: 'red' }],
      highlights: [],
      rings: ['d4'],
    });
  });

  it('never draws orange', () => {
    const drawn = looksShapes([mark('red', 'a1', 'a8'), mark('blue', 'b2', 'b8'), mark('ring', 'c3', 'c8')]);
    expect(JSON.stringify(drawn)).not.toContain('orange');
  });

  it('the switch, its list, the stop card, the Train page and the play page never say orange', () => {
    for (const f of ['simple/LooksToggle.tsx', 'simple/LooksStopCard.tsx', 'train/TrainHub.tsx', 'play/PlayPage.tsx']) {
      expect(/orange/i.test(read(f)), f).toBe(false);
    }
    // the stop card says it with the shield, in red
    expect(read('simple/LooksStopCard.tsx')).toContain('ShieldAlert');
  });

  it('shows at most three marks of each colour', () => {
    const many = ['a1', 'b1', 'c1', 'd1', 'e1'].map((sq) => mark('ring', sq, 'h8'));
    expect(shownLooks(many)).toHaveLength(3);
    expect(looksShapes(many).rings).toEqual(['a1', 'b1', 'c1']);
  });
});
