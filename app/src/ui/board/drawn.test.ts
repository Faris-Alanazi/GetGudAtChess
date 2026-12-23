// What a board puts on the page at its very first drawing (no browser needed): every piece on its square, for the side at
// the bottom, the coloured squares, the letters on the edge, the names, and nothing to press on a small picture.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Board, type BoardProps } from './Board';
import { SquareNames } from './SquareNames';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Black's queen on h4 gives check. */
const CHECK = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const html = (p: Partial<BoardProps> = {}) => renderToStaticMarkup(createElement(Board, { fen: START, ...p }));
/** By square: the piece and how far it is moved from the top left corner, in squares ("wK 4,7"). */
const pieces = (text: string) => Object.fromEntries([...text.matchAll(/data-piece="(\w\w)" data-square="(\w\d)"[^>]*translate\((\d+)%, (\d+)%\)/g)].map((m) => [m[2], `${m[1]} ${Number(m[3]) / 100},${Number(m[4]) / 100}`]));
/** By square: the classes of a coloured square, and its place. */
const squares = (text: string) => Object.fromEntries([...text.matchAll(/data-square="(\w\d)" class="cc-square ([^"]*)" style="left:([\d.]+)%;top:([\d.]+)%"/g)].map((m) => [m[1], { is: m[2], col: Number(m[3]) / 12.5, row: Number(m[4]) / 12.5 }]));
const letters = (text: string, edge: 'ranks' | 'files') => [...(new RegExp(`cc-letters ${edge}"[^>]*>(.*?)</div>`).exec(text)?.[1] ?? '').matchAll(/<span class="on-(\w+)">(\w)</g)].map((m) => `${m[2]} ${m[1]}`);
const names = (text: string) => [...text.matchAll(/class="cc-name [^"]*"[^>]*>(\w\d)</g)].map((m) => m[1]);
const count = (text: string, what: RegExp) => (text.match(what) ?? []).length;

describe('the first drawing of a board', () => {
  it('has every piece on its square, with White at the bottom and with Black', () => {
    const white = pieces(html());
    expect(Object.keys(white)).toHaveLength(32);
    expect(white).toMatchObject({ a8: 'bR 0,0', h8: 'bR 7,0', e1: 'wK 4,7', d1: 'wQ 3,7', a2: 'wP 0,6' });
    const black = pieces(html({ orientation: 'black' }));
    expect(Object.keys(black)).toHaveLength(32);
    expect(black).toMatchObject({ a8: 'bR 7,7', h8: 'bR 0,7', e1: 'wK 3,0', d1: 'wQ 4,0', a2: 'wP 7,1' });
  });

  it('says which side is at the bottom', () => {
    expect(html()).toContain('data-orientation="white"');
    expect(html({ orientation: 'black' })).toContain('data-orientation="black"');
  });

  it('colours the last move, a king in check and what the page marks; a square keeps all of it', () => {
    expect(squares(html({ lastMove: ['e2', 'e4'] }))).toEqual({ e2: { is: 'last-move', col: 4, row: 6 }, e4: { is: 'last-move', col: 4, row: 4 } });
    expect(squares(html({ fen: CHECK, orientation: 'black' }))).toEqual({ e1: { is: 'check', col: 3, row: 0 } });
    expect(squares(html({ fen: CHECK, check: false }))).toEqual({});
    const all = squares(html({ lastMove: ['e2', 'e4'], highlights: [{ square: 'e4', color: 'brilliant' }, { square: 'd5', color: 'red' }], rings: ['e4'], shapes: [{ orig: 'c3', brush: 'blue' }] }));
    expect(Object.fromEntries(Object.entries(all).map(([sq, s]) => [sq, s.is]))).toEqual({ e2: 'last-move', e4: 'last-move hl-m-brilliant hl-ring', d5: 'hl-red', c3: 'hl-blue' });
  });

  it('has the numbers down the left side and the letters along the bottom, each in the colour of the other squares', () => {
    expect(letters(html(), 'ranks')).toEqual(['8 light', '7 dark', '6 light', '5 dark', '4 light', '3 dark', '2 light', '1 dark']);
    expect(letters(html(), 'files')).toEqual(['a dark', 'b light', 'c dark', 'd light', 'e dark', 'f light', 'g dark', 'h light']);
    expect(letters(html({ orientation: 'black' }), 'ranks').join(' ')).toMatch(/^1 light 2 dark/);
    expect(letters(html({ orientation: 'black' }), 'files').join(' ')).toMatch(/^h dark g light/);
  });

  it('the names of the squares: every one, but none under a move mark', () => {
    const layer = (but?: string) => names(renderToStaticMarkup(createElement(SquareNames, { orientation: 'white', but })));
    expect(new Set(layer()).size).toBe(64);
    expect(layer('e4')).toHaveLength(63);
    expect(layer('e4')).not.toContain('e4');
    expect(names(html())).toEqual([]); // they are off until he switches them on
  });

  it('is touched only where pieces can be moved: elsewhere a finger scrolls the page', () => {
    expect(html({ movable: 'white' })).toContain('can-move');
    expect(html({ movable: 'both' })).toContain('can-move');
    expect(html({ movable: 'black' })).not.toContain('can-move'); // White is to move
    expect(html({ movable: 'none' })).not.toContain('can-move');
  });

  it('a small picture has its pieces and arrows, and nothing else', () => {
    const text = html({ picture: true, movable: 'both', shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }] });
    expect(Object.keys(pieces(text))).toHaveLength(32);
    expect(count(text, /class="cc-arrow"/g)).toBe(1);
    expect(count(text, /cc-letters|cc-name|can-move|cc-drawn live/g)).toBe(0);
  });

  it('a position that cannot be read breaks nothing', () => {
    expect(Object.keys(pieces(html({ fen: '' })))).toHaveLength(0);
    expect(Object.keys(pieces(html({ fen: 'what is this' })))).toHaveLength(0);
    expect(pieces(html({ fen: '8/8/8/8/8/8/8/K7 w - - 0 1' }))).toEqual({ a1: 'wK 0,7' });
  });
});
