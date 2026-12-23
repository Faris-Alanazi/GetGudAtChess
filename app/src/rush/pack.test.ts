import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromPackRow, lazyPackPuzzle, loadPack, type PackRow } from './pack';

const ROW: PackRow = ['m1', '6k1/6pp/8/8/8/8/8/RR4K1 b - - 0 1', 'g8h8 a1a8', 900, 'mateIn1 backRankMate short'];

describe('fromPackRow', () => {
  it('plays the opponent\'s first move as the lead; the solver sees the position after it', () => {
    expect(fromPackRow(ROW)).toEqual({
      id: 'li:m1', source: 'lichess', fen: '7k/6pp/8/8/8/8/8/RR4K1 w - - 1 2', solution: ['a1a8'], rating: 900,
      themes: ['mate1', 'backRank'], lead: { fen: ROW[1], uci: 'g8h8' },
    });
  });

  it('gives null when a move is not legal, or there is nothing to solve', () => {
    expect(fromPackRow(['x', ROW[1], 'g8h8 a1a9', 900, 'fork'])).toBeNull();
    expect(fromPackRow(['x', ROW[1], 'g8g6 a1a8', 900, 'fork'])).toBeNull();
    expect(fromPackRow(['x', ROW[1], 'g8h8', 900, 'fork'])).toBeNull();
    expect(fromPackRow(['x', 'not a fen', 'g8h8 a1a8', 900, 'fork'])).toBeNull();
  });

  it('gives other when no theme is known', () => {
    expect(fromPackRow([ROW[0], ROW[1], ROW[2], 900, 'crushing'])!.themes).toEqual(['other']);
  });
});

describe('loadPack', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is empty when the pack is missing (or the server answers with the app page)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    expect(await loadPack()).toEqual([]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html><html></html>', { status: 200 })));
    expect(await loadPack()).toEqual([]);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await loadPack()).toEqual([]);
  });

  it('reads the rows without replaying them; a row that cannot be played has an empty position', async () => {
    const body = { v: 1, source: 'test', built: 0, puzzles: [ROW, ['bad', ROW[1], 'a1a9 a1a8', 900, 'fork']] };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    const out = await loadPack();
    expect(out.map((p) => p.id)).toEqual(['li:m1', 'li:bad']);
    expect(out[0].fen).toBe(fromPackRow(ROW)!.fen);
    expect(out[1].fen).toBe('');
  });
});

describe('lazyPackPuzzle', () => {
  it('is the same puzzle as the fully checked one', () => {
    const lazy = lazyPackPuzzle(ROW);
    const full = fromPackRow(ROW)!;
    expect({ ...lazy }).toEqual(full);
    expect(lazy.fen).toBe(full.fen);   // asked twice: the same answer
    const long = lazyPackPuzzle(['p1', '8/1P6/8/8/8/8/k7/7K b - - 0 1', 'a2a3 b7b8q a3a4 b8b4', 700, 'promotion']);
    expect(long.solution).toEqual(['b7b8q', 'a3a4', 'b8b4']);
    expect(long.lead).toEqual({ fen: '8/1P6/8/8/8/8/k7/7K b - - 0 1', uci: 'a2a3' });
    expect(long.fen.split(' ')[1]).toBe('w');
  });

  it('has an empty position when there is nothing to solve', () => {
    expect(lazyPackPuzzle(['x', ROW[1], 'g8h8', 900, 'fork']).fen).toBe('');
    expect(lazyPackPuzzle(['x', 'not a fen', 'g8h8 a1a8', 900, 'fork']).fen).toBe('');
  });
});
