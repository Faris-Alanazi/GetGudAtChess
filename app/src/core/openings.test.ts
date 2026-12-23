import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { fingerprint, followBook, positionKey, type Book } from './openings';

/** The positions after each move of a line, from the start. */
function fensOf(sans: string[]): string[] {
  const c = new Chess();
  return sans.map((san) => {
    c.move(san);
    return c.fen();
  });
}

const real = JSON.parse(readFileSync('public/openings/book.json', 'utf8')) as Book;

describe('the book of openings', () => {
  it('was built from the whole list', () => {
    expect(real.names.length).toBeGreaterThan(3500);
    expect(Object.keys(real.positions).length).toBeGreaterThan(7000);
  });

  it('follows the Italian Game move by move and names it', () => {
    const r = followBook(real, fensOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']));
    expect(r.map((m) => m.book)).toEqual([true, true, true, true, true]);
    expect(r[0].name).toBe("King's Pawn Game");
    expect(r[4].name).toBe('Italian Game');
    expect(r[4].eco).toBe('C50');
  });

  it('knows the same position reached by another order of moves', () => {
    // 1. d4 d5 2. Nf3 and 1. Nf3 d5 2. d4 are the same position
    const a = followBook(real, fensOf(['d4', 'd5', 'Nf3']));
    const b = followBook(real, fensOf(['Nf3', 'd5', 'd4']));
    expect(a[2].book).toBe(true);
    expect(b[2].book).toBe(true);
  });

  it('leaves the book at the first unknown position and stays out, keeping the last name', () => {
    const r = followBook(real, fensOf(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'h5', 'd3', 'a5']));
    expect(r.map((m) => m.book)).toEqual([true, true, true, true, true, false, false, false]);
    expect(r[7].name).toBe('Italian Game');
  });

  it('marks nothing in a game that does not start from the usual position', () => {
    expect(followBook(real, ['8/8/8/4k3/8/4K3/4P3/8 b - - 1 1']).map((m) => m.book)).toEqual([false]);
    expect(followBook(real, [])).toEqual([]);
  });
});

describe('position keys', () => {
  it('ignore the move counters and nothing else', () => {
    const a = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const b = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 7 12';
    expect(positionKey(a)).toBe(positionKey(b));
    expect(positionKey(a)).not.toBe(positionKey(a.replace(' b ', ' w ')));
  });

  it('fingerprints are stable and different for different texts', () => {
    expect(fingerprint('abc')).toBe(fingerprint('abc'));
    expect(fingerprint('abc')).not.toBe(fingerprint('abd'));
    expect(fingerprint('')).toMatch(/^[0-9a-z]+$/);
    const seen = new Set(Object.keys(real.positions));
    expect(seen.size).toBe(Object.keys(real.positions).length);
  });
});
