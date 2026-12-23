// The pictures of the pieces. pieces.css is their one source, so this is what keeps them whole: all twelve, none with a
// cross, none changed without its outline being measured again, and nobody who draws a piece in another way.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pieceCode } from './core/placement';
import { PIECE_KEYS, pieceKeyOf } from './outlines';

const src = path.join(process.cwd(), 'src');
const css = readFileSync(path.join(src, 'ui/board/pieces.css'), 'utf8');
/** "white-king" -> its picture, as SVG text. */
const PICTURES = Object.fromEntries([...css.matchAll(/--pc-(\w+-\w+): url\('data:image\/svg\+xml;base64,([^']+)'\);/g)]
  .map((m) => [m[1], Buffer.from(m[2], 'base64').toString('utf8')]));

/** Every file under src that can draw something, as [path from src with forward slashes, text]. */
function files(): [string, string][] {
  const out: [string, string][] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx?|css|svg)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push([path.relative(src, p).replace(/\\/g, '/'), readFileSync(p, 'utf8')]);
    }
  };
  walk(src);
  return out;
}

describe('the pictures of the pieces', () => {
  it('all twelve are there, and each is a whole picture', () => {
    expect(Object.keys(PICTURES).sort()).toEqual([...PIECE_KEYS].sort());
    for (const k of PIECE_KEYS) expect(PICTURES[k], k).toMatch(/^<svg [^]*<\/svg>$/);
  });

  it('none has a cross', () => {
    // the strokes that drew one: two on top of the king, the small plus on the bishop's hat
    for (const k of PIECE_KEYS) for (const stroke of ['11.63V6', 'M20 8h5', 'v5M20 18h5']) expect(PICTURES[k], `${k} has the stroke ${stroke}`).not.toContain(stroke);
  });

  it('a picture that changes is measured again: arrows start and stop at the edge of the piece (outlines.ts)', () => {
    // Changed a picture on purpose? Measure its outline first, then write its new number here.
    const numbers = {
      'white-pawn': 'c2d652c07fcd', 'black-pawn': 'fbf212c48bae', 'white-bishop': '7d2cda661137', 'black-bishop': 'fa0ee91a8b7c',
      'white-knight': '1407efd029cc', 'black-knight': 'c9c51d6d11c2', 'white-rook': 'c70331178133', 'black-rook': '6408c626e971',
      'white-queen': '06cd2e8ab404', 'black-queen': '11989a32b892', 'white-king': '023c24e717ee', 'black-king': 'fd45869f8fa1',
    };
    expect(Object.fromEntries(PIECE_KEYS.map((k) => [k, createHash('sha256').update(PICTURES[k]).digest('hex').slice(0, 12)]))).toEqual(numbers);
  });

  it('every piece of the board gets its own picture', () => {
    for (const letter of 'KQRBNPkqrbnp') expect(css).toContain(`.cc-piece.${pieceCode(letter)} { --pc: var(--pc-${pieceKeyOf(letter)}); }`);
  });
});

describe('nobody draws a piece in another way', () => {
  it('no other file holds a picture of its own, and no screen shows the chess letters of a font (their king and bishop carry a cross)', () => {
    // readPasted.ts knows those letters too: it reads them in a pasted game and shows none
    const offenders = files().filter(([f, text]) => f !== 'ui/board/pieces.css' && (/svg\+xml/.test(text) || (/\.(tsx|css)$/.test(f) && /[\u2654-\u265F]/.test(text)))).map(([f]) => f);
    expect(offenders).toEqual([]);
  });

  it('a screen that shows a piece beside a board takes its picture from here, not a piece of the board', () => {
    // var(--pc-<colour>-<role>), as the promotion choice, the palette of "Set up a position" and the small boards do
    const offenders = files().filter(([f, text]) => /\.tsx$/.test(f) && f !== 'ui/board/core/BoardCore.tsx' && /cc-piece/.test(text)).map(([f]) => f);
    expect(offenders).toEqual([]);
  });
});
