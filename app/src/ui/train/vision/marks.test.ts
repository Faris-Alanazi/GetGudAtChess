// "Board vision" on the game pages: what the last move changed, in the colours of the questions.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { VisionLook } from '../../../contracts/types';
import { pictureOf, type Picture } from '../../../core';
import { VISION_TITLE, changeLegend, changeShapes } from './marks';

const ALL: VisionLook[] = ['attacks', 'danger', 'protection'];
const pic = (fen: string, uci: string): Picture => pictureOf(fen, uci)!;
const UI = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(UI, rel), 'utf8');

// Black's bishop goes to c5: it attacks White's knight on d4, which nothing protects; the bishop stands alone there.
const THEIR_MOVE = pic('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5');
// White's knight goes to d4: it attacks Black's free rook on e6, and stands where the bishop on c5 takes it.
const MY_MOVE = pic('4k3/8/4r3/2b5/8/1N6/8/7K w - - 0 1', 'b3d4');
// White's knight leaves the bishop on b2 behind: on d5 nothing protects it.
const WENT_ALONE = pic('4k3/8/8/8/8/2N5/1B6/4K3 w - - 0 1', 'c3d5');
// White's knight comes to c3 and protects the pawn on e4: protection gained, which the game pages no longer show.
const NOW_PROTECTED = pic('4k3/8/8/8/4P3/8/8/1N2K3 w - - 0 1', 'b1c3');

describe('what the last move changed, seen by the player', () => {
  it('their move: red arrows to what it attacks (Threat?), my piece they can take on a red square', () => {
    const { shapes, badges, rings } = changeShapes(THEIR_MOVE, 'white', ALL);
    expect(shapes).toEqual([{ orig: 'c5', dest: 'd4', brush: 'red' }, { orig: 'd4', brush: 'red' }]);
    expect(rings).toEqual([]);
    // their bishop has no protector where it stands: a "!" in blue, the colour of what I can win
    expect(badges).toEqual([{ square: 'c5', tone: 'blue', text: '!' }]);
  });

  it('the same move seen by the side that played it: blue arrows (Chance?), their piece I can take in blue', () => {
    const { shapes, badges, rings } = changeShapes(THEIR_MOVE, 'black', ALL);
    expect(shapes).toEqual([{ orig: 'c5', dest: 'd4', brush: 'blue' }, { orig: 'd4', brush: 'blue' }]);
    expect(rings).toEqual([]);
    expect(badges).toEqual([{ square: 'c5', tone: 'red', text: '!' }]);
  });

  it('my move: blue arrows to what it attacks, blue for theirs I can take, and a dashed red ring round mine they can take (Safe?)', () => {
    // the same fact as the ring of the Colours switch, so it looks the same: a ring, never a red square
    expect(changeShapes(MY_MOVE, 'white', ALL)).toEqual({
      shapes: [{ orig: 'd4', dest: 'e6', brush: 'blue' }, { orig: 'e6', brush: 'blue' }],
      badges: [],
      rings: ['d4'],
    });
  });

  it('a piece that lost its protector gets a small "!", never a coloured square, a ring or green', () => {
    expect(changeShapes(WENT_ALONE, 'white', ALL)).toEqual({ shapes: [], badges: [{ square: 'd5', tone: 'red', text: '!' }], rings: [] });
  });

  it('protection gained is not shown on the game pages (the practice still asks for it)', () => {
    expect(NOW_PROTECTED.protection.some((c) => c.now === 'protected')).toBe(true);
    expect(changeShapes(NOW_PROTECTED, 'white', ALL)).toEqual({ shapes: [], badges: [], rings: [] });
  });

  it('only the looks asked for', () => {
    expect(changeShapes(MY_MOVE, 'white', ['attacks'])).toEqual({ shapes: [{ orig: 'd4', dest: 'e6', brush: 'blue' }], badges: [], rings: [] });
    expect(changeShapes(THEIR_MOVE, 'white', ['attacks', 'danger']).badges).toEqual([]);
  });
});

describe('the words beside the board', () => {
  it('the legend names only what is on the board', () => {
    expect(changeLegend(THEIR_MOVE, 'white', ALL)).toEqual([
      { mark: 'arrow', tone: 'red', text: 'their move attacks' },
      { mark: 'square', tone: 'red', text: 'mine they can take' },
      { mark: 'badge', tone: 'blue', text: 'theirs lost its protector' },
    ]);
    expect(changeLegend(MY_MOVE, 'white', ALL)).toEqual([
      { mark: 'arrow', tone: 'blue', text: 'my move attacks' },
      { mark: 'ring', tone: 'red', text: 'mine they can take after my move (Safe?)' },
      { mark: 'square', tone: 'blue', text: 'theirs I can take' },
    ]);
    expect(changeLegend(NOW_PROTECTED, 'white', ALL)).toEqual([]);
  });

  it('the button says the colours in the words of the questions', () => {
    expect(VISION_TITLE).toContain('Red is Threat?');
    expect(VISION_TITLE).toContain('Blue is Chance?');
    expect(VISION_TITLE).toContain('A red ring is Safe?');
    expect(VISION_TITLE).toContain('!');
    expect(VISION_TITLE).not.toMatch(/green|yellow|Better\?|orange/i);
  });
});

describe('the game pages draw what the last move changed', () => {
  const PAGES = ['play/PlayPage.tsx'];

  it('with the arrows, squares, "!" signs and ring of changeShapes, and the legend of only those marks', () => {
    for (const f of PAGES) {
      const src = read(f);
      expect(src, f).toContain('changeShapes(');
      expect(src, f).toContain('<ChangeLegend');
      expect(src, f).toMatch(/\bsigns=\{/);
      expect(src, f).toMatch(/\brings=\{/);
    }
  });
});
