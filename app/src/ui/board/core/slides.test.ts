import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { readPlacement } from './placement';
import { type Scene, changeOf, follow, forget, sceneOf } from './slides';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const place = (fen: string) => fen.split(' ')[0];
/** The position after a move (or some), as the page would give it. */
function after(fen: string, ...moves: string[]): string {
  const c = new Chess(fen);
  for (const m of moves) c.move(m);
  return c.fen();
}
const change = (a: string, b: string) => changeOf(readPlacement(a), readPlacement(b));
/** "e2-e4" for every piece that went somewhere, in a fixed order. */
const ways = (a: string, b: string) => change(a, b).moves.map((m) => `${m.from}-${m.to}`).sort();

describe('which piece went where', () => {
  it('nothing changed: nothing moves', () => {
    expect(change(START, START)).toEqual({ moves: [], gone: [], fresh: [] });
  });

  it('a quiet move is one piece', () => {
    expect(change(START, after(`${START} w KQkq - 0 1`, 'Nf3'))).toEqual({ moves: [{ from: 'g1', to: 'f3' }], gone: [], fresh: [] });
  });

  it('a capture: one piece moves, the other one is gone', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(change(fen, after(fen, 'exd5'))).toEqual({ moves: [{ from: 'e4', to: 'd5' }], gone: ['d5'], fresh: [] });
  });

  it('and back again: the taken piece is there again', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(change(after(fen, 'exd5'), fen)).toEqual({ moves: [{ from: 'd5', to: 'e4' }], gone: [], fresh: ['d5'] });
  });

  it('castling moves two pieces: both sides, both ways', () => {
    const fen = (turn: string) => `r3k2r/8/8/8/8/8/8/R3K2R ${turn} KQkq - 0 1`;
    expect(ways(fen('w'), after(fen('w'), 'O-O'))).toEqual(['e1-g1', 'h1-f1']);
    expect(ways(fen('w'), after(fen('w'), 'O-O-O'))).toEqual(['a1-d1', 'e1-c1']);
    expect(ways(fen('b'), after(fen('b'), 'O-O'))).toEqual(['e8-g8', 'h8-f8']);
    expect(ways(fen('b'), after(fen('b'), 'O-O-O'))).toEqual(['a8-d8', 'e8-c8']);
  });

  it('en passant: the pawn that is taken does not stand where the other one goes', () => {
    const fen = 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3';
    expect(change(fen, after(fen, 'exf6'))).toEqual({ moves: [{ from: 'e5', to: 'f6' }], gone: ['f5'], fresh: [] });
  });

  it('a pawn that promotes is the same piece, for both sides', () => {
    const white = '7k/1P6/8/8/8/8/8/K7 w - - 0 1';
    for (const p of ['Q', 'R', 'B', 'N']) expect(change(white, after(white, `b8=${p}`))).toEqual({ moves: [{ from: 'b7', to: 'b8' }], gone: [], fresh: [] });
    const black = '7k/8/8/8/8/8/6p1/K7 b - - 0 1';
    expect(change(black, after(black, 'g1=N'))).toEqual({ moves: [{ from: 'g2', to: 'g1' }], gone: [], fresh: [] });
  });

  it('promotion with a capture, forwards and back', () => {
    const fen = 'r6k/1P6/8/8/8/8/8/K7 w - - 0 1';
    const then = after(fen, 'bxa8=Q');
    expect(change(fen, then)).toEqual({ moves: [{ from: 'b7', to: 'a8' }], gone: ['a8'], fresh: [] });
    expect(change(then, fen)).toEqual({ moves: [{ from: 'a8', to: 'b7' }], gone: [], fresh: ['a8'] });
  });

  it('a pawn that already stands on the last row and becomes a queen there stays the same piece', () => {
    expect(change('1P5k/8/8/8/8/8/8/K7', '1Q5k/8/8/8/8/8/8/K7')).toEqual({ moves: [{ from: 'b8', to: 'b8' }], gone: [], fresh: [] });
  });

  it('a second queen does not send the first one away', () => {
    const fen = '7k/1P6/8/8/8/8/8/K2Q4 w - - 0 1';
    expect(ways(fen, after(fen, 'b8=Q'))).toEqual(['b7-b8']);
  });

  it('two equal pieces: the one that stands still stands still', () => {
    // both knights can go to d2: only the one from b1 does
    const fen = '4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1';
    expect(ways(fen, after(fen, 'Nbd2'))).toEqual(['b1-d2']);
    // both rooks can go to d1
    const rooks = '4k3/8/8/8/8/8/6K1/R6R w - - 0 1';
    expect(ways(rooks, after(rooks, 'Rad1'))).toEqual(['a1-d1']);
  });

  it('two equal pieces that both moved: each takes the nearer square, so they do not cross', () => {
    expect(ways('8/8/8/8/8/8/8/R4R2', '8/8/8/8/8/8/8/3RR3')).toEqual(['a1-d1', 'f1-e1']);
    expect(ways('8/8/8/8/8/8/8/1N4N1', '8/8/8/8/8/2N2N2/8/8')).toEqual(['b1-c3', 'g1-f3']);
  });

  it('a piece takes one of the other colour, never a piece of its own letter by mistake', () => {
    // the white rook goes to where the black rook stood; the black rook is gone, it did not "go" anywhere
    expect(change('3r3k/8/8/8/8/8/8/3R3K', '3R3k/8/8/8/8/8/8/7K')).toEqual({ moves: [{ from: 'd1', to: 'd8' }], gone: ['d8'], fresh: [] });
  });

  it('a jump of thirty half-moves: no piece is counted twice, none is lost', () => {
    const c = new Chess();
    for (const m of 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6 d4 Bd6 Re1 Qh4 g3 Qh3 Be3 Bg4'.split(' ')) c.move(m);
    const [a, b] = [readPlacement(START), readPlacement(c.fen())];
    const got = changeOf(a, b);
    const from = got.moves.map((m) => m.from), to = got.moves.map((m) => m.to);
    expect(new Set(from).size).toBe(from.length);
    expect(new Set(to).size).toBe(to.length);
    // everything that stands on the new board has come from somewhere: a stay, a move or fresh
    const stays = [...b].filter(([sq, l]) => a.get(sq) === l).length;
    expect(stays + got.moves.length + got.fresh.length).toBe(b.size);
    expect(stays + got.moves.length + got.gone.length).toBe(a.size);
    for (const m of got.moves) expect(b.get(m.to)).toBe(a.get(m.from));
    expect(ways(START, c.fen())).toContain('e1-g1');
  });

  it('two positions with nothing in common: everything goes, everything comes', () => {
    const got = change('8/8/8/3q4/8/2n5/8/8', '8/8/8/8/3Q4/8/5B2/8');
    expect(got.moves).toEqual([]);
    expect(got.gone.sort()).toEqual(['c3', 'd5']);
    expect(got.fresh.sort()).toEqual(['d4', 'f2']);
    expect(change('8/8/8/8/8/8/8/8', START).fresh).toHaveLength(32);
    expect(change(START, '8/8/8/8/8/8/8/8').gone).toHaveLength(32);
  });
});

describe('the pieces on the board from one position to the next', () => {
  const at = (s: Scene, square: string) => s.pieces.find((p) => p.square === square && !p.gone);
  const standing = (s: Scene) => s.pieces.filter((p) => !p.gone);
  const go = (s: Scene, fen: string, how: Partial<Parameters<typeof follow>[2]> = {}) => follow(s, place(fen), { fade: true, still: false, byHand: null, ...how });

  it('every piece has a number of its own', () => {
    const s = sceneOf(START);
    expect(s.pieces).toHaveLength(32);
    expect(new Set(s.pieces.map((p) => p.id)).size).toBe(32);
    expect(s.pieces.every((p) => !p.gone && !p.moved)).toBe(true);
  });

  it('keeps it when it moves, takes and promotes', () => {
    const fen = 'r6k/1P6/8/8/8/8/8/K7 w - - 0 1';
    const a = sceneOf(place(fen));
    const b = go(a, after(fen, 'bxa8=Q'));
    expect(at(b, 'a8')).toMatchObject({ id: at(a, 'b7')!.id, letter: 'Q', moved: true, still: false });
  });

  it('a taken piece fades out where it stood; without fading it is gone at once', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const a = sceneOf(place(fen));
    const b = go(a, after(fen, 'exd5'));
    expect(b.pieces.filter((p) => p.gone)).toEqual([{ ...at(a, 'd5')!, gone: true }]);
    expect(standing(b)).toHaveLength(31);
    expect(go(a, after(fen, 'exd5'), { fade: false }).pieces).toHaveLength(31);
    expect(forget(b, at(a, 'd5')!.id).pieces).toHaveLength(31);
  });

  it('the order of the list never changes (a piece that is moved in the page forgets that it was sliding)', () => {
    const c = new Chess();
    let s = sceneOf(START);
    for (const m of 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bg4 h3 Bxf3 Qxf3 c6 Bd2 Nbd7 O-O-O e6 Bc4 Bb4'.split(' ')) {
      c.move(m);
      s = go(s, c.fen());
      const ids = s.pieces.map((p) => p.id);
      expect(ids).toEqual([...ids].sort((x, y) => x - y));
    }
  });

  it('a piece he put there by hand stands at once; the rook of his castling slides', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const s = go(sceneOf(place(fen)), after(fen, 'O-O'), { byHand: { from: 'e1', to: 'g1' } });
    expect(at(s, 'g1')).toMatchObject({ letter: 'K', still: true });
    expect(at(s, 'f1')).toMatchObject({ letter: 'R', still: false, moved: true });
    // and the next change is a slide again
    const back = go(s, fen);
    expect(at(back, 'e1')).toMatchObject({ letter: 'K', still: false, moved: true });
  });

  it('his move and the answer in one step: his piece stands, the answer slides', () => {
    const s = go(sceneOf(START), after(`${START} w KQkq - 0 1`, 'e4', 'e5'), { byHand: { from: 'e2', to: 'e4' } });
    expect(at(s, 'e4')).toMatchObject({ still: true });
    expect(at(s, 'e5')).toMatchObject({ still: false, moved: true });
  });

  it('something else happened than what he did by hand: everything slides', () => {
    const s = go(sceneOf(START), after(`${START} w KQkq - 0 1`, 'd4'), { byHand: { from: 'e2', to: 'e4' } });
    expect(at(s, 'd4')).toMatchObject({ still: false, moved: true });
  });

  it('a turned board: nothing slides, nothing fades', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const s = go(go(sceneOf(place(fen)), after(fen, 'exd5')), after(fen, 'exd5'), { still: true });
    expect(s.pieces).toHaveLength(31);
    expect(s.pieces.every((p) => p.still && !p.gone)).toBe(true);
  });

  it('a step back while the taken piece still fades brings the same piece back', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const a = sceneOf(place(fen));
    const c = go(go(a, after(fen, 'exd5')), fen);
    expect(c.pieces).toHaveLength(32);
    expect(at(c, 'd5')!.id).toBe(at(a, 'd5')!.id);
    expect(c.pieces.some((p) => p.gone)).toBe(false);
  });

  it('fifteen quick steps forward and back leave exactly the pieces of the position', () => {
    const c = new Chess();
    const fens = [c.fen()];
    for (const m of 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bg4 h3 Bxf3 Qxf3 c6 Bd2'.split(' ')) { c.move(m); fens.push(c.fen()); }
    let s = sceneOf(START);
    for (const f of [...fens.slice(1), ...fens.slice(0, -1).reverse()]) {
      s = go(s, f);
      const now = readPlacement(f);
      expect(standing(s)).toHaveLength(now.size);
      for (const p of standing(s)) expect(now.get(p.square)).toBe(p.letter);
      expect(new Set(standing(s).map((p) => p.square)).size).toBe(now.size);
    }
    // the ones that still fade go one by one, each with its own number
    for (const p of s.pieces.filter((x) => x.gone)) s = forget(s, p.id);
    expect(s.pieces).toHaveLength(32);
  });
});
