import { describe, expect, it } from 'vitest';
import { legalDests } from '../../../core';
import { type Deed, type Hand, type HandEvent, type Table, EMPTY_HAND, step } from './hand';
import { readPlacement } from './placement';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** The side to move may move, as the page says it with movable 'both' (or its own colour). */
const tableOf = (fen: string): Table => ({ pieces: readPlacement(fen), side: fen.split(' ')[1] === 'b' ? 'black' : 'white', dests: legalDests(fen) });
const locked = (fen: string): Table => ({ pieces: readPlacement(fen), side: null, dests: null });
const free = (placement: string): Table => ({ pieces: readPlacement(placement), side: 'both', dests: null });

/** A hand on a board: every event goes through it, and what it did is written down. One square is 100 pixels wide here. */
function player(table: Table) {
  let hand: Hand = EMPTY_HAND;
  const deeds: Deed[] = [];
  const mid = (sq: string | null): [number, number] => (sq === null ? [900, 400] : [(sq.charCodeAt(0) - 97) * 100 + 50, (8 - Number(sq[1])) * 100 + 50]);
  const send = (e: HandEvent) => { const r = step(hand, e, table); hand = r.hand; if (r.deed) deeds.push(r.deed); };
  const me = {
    deeds, mid,
    get hand() { return hand; },
    get picked() { return hand.picked; },
    get lifted() { return !!hand.press?.lifted; },
    down: (sq: string, pointer = 1) => { const [x, y] = mid(sq); send({ type: 'down', pointer, square: sq, x, y, slop: 4 }); return me; },
    /** To the middle of a square (null: beside the board), or some pixels from the middle of where it is. */
    to: (sq: string | null, dx = 0, dy = 0, pointer = 1) => { const [x, y] = mid(sq); send({ type: 'move', pointer, square: sq, x: x + dx, y: y + dy }); return me; },
    up: (sq: string | null, pointer = 1) => { send({ type: 'up', pointer, square: sq }); return me; },
    tap: (sq: string) => me.down(sq).up(sq),
    letGo: () => { send({ type: 'letGo' }); return me; },
    /** The page shows something else, or allows something else. */
    now: (t: Table) => { table = t; send({ type: 'table' }); return me; },
    fresh: (letter: string) => { send({ type: 'fresh', pointer: 1, letter, x: 900, y: 400, slop: 4 }); return me; },
  };
  return me;
}

describe('a tap', () => {
  it('picks a piece of the side that may move, already when it is pressed', () => {
    const p = player(tableOf(START)).down('e2');
    expect(p.picked).toBe('e2');
    expect(p.up('e2').picked).toBe('e2');
    expect(p.hand.press).toBeNull();
    expect(p.deeds).toEqual([]);
  });

  it('on a legal square moves, already when it is pressed', () => {
    const p = player(tableOf(START)).tap('e2').down('e4');
    expect(p.deeds).toEqual([{ type: 'move', from: 'e2', to: 'e4', byHand: false }]);
    expect(p.picked).toBeNull();
    p.up('e4');
    expect(p.deeds).toHaveLength(1);
  });

  it('on another own piece picks that one', () => {
    expect(player(tableOf(START)).tap('e2').tap('g1').picked).toBe('g1');
  });

  it('elsewhere lets go: an empty square, or a piece of the other side that cannot be taken', () => {
    expect(player(tableOf(START)).tap('e2').tap('e5').picked).toBeNull();
    const p = player(tableOf(START)).tap('d2').tap('d7');
    expect(p.picked).toBeNull();
    expect(p.deeds).toEqual([]);
  });

  it('on the same piece again lets go', () => {
    const p = player(tableOf(START)).tap('e2').down('e2');
    expect(p.picked).toBe('e2'); // not yet: he may be about to drag it
    expect(p.up('e2').picked).toBeNull();
  });

  it('on a piece that has no move still picks it (he sees that it cannot go anywhere)', () => {
    expect(player(tableOf(START)).tap('a1').picked).toBe('a1');
  });

  it('never picks a piece of the side that is not to move', () => {
    expect(player(tableOf(START)).tap('e7').picked).toBeNull();
    expect(player(tableOf('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).tap('d2').picked).toBeNull();
  });
});

describe('a drag', () => {
  it('begins after a few pixels, not at once: a trembling tap stays a tap', () => {
    const p = player(tableOf(START)).down('e2').to('e2', 2, -2);
    expect(p.lifted).toBe(false);
    expect(p.up('e2').picked).toBe('e2');
    expect(player(tableOf(START)).down('e2').to('e2', 4, 0).lifted).toBe(true);
  });

  it('that has begun goes on, also when it comes back to where it began', () => {
    expect(player(tableOf(START)).down('e2').to('e3').to('e2').lifted).toBe(true);
  });

  it('knows the square under the pointer', () => {
    const p = player(tableOf(START)).down('e2').to('e3');
    expect(p.hand.press!.over).toBe('e3');
    expect(p.to(null).hand.press!.over).toBeNull();
  });

  it('to a legal square moves', () => {
    const p = player(tableOf(START)).down('e2').to('e3').to('e4').up('e4');
    expect(p.deeds).toEqual([{ type: 'move', from: 'e2', to: 'e4', byHand: true }]);
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('to any other square puts the piece back, and it is not picked any more', () => {
    for (const sq of ['e5', 'd1', 'e7']) {
      const p = player(tableOf(START)).down('e2').to(sq).up(sq);
      expect(p.deeds).toEqual([]);
      expect(p.hand).toEqual(EMPTY_HAND);
    }
  });

  it('off the board puts it back too', () => {
    const p = player(tableOf(START)).down('e2').to(null).up(null);
    expect(p.deeds).toEqual([]);
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('back to its own square keeps it picked, also when it was picked before', () => {
    expect(player(tableOf(START)).down('e2').to('e4').to('e2').up('e2').picked).toBe('e2');
    expect(player(tableOf(START)).tap('e2').down('e2').to('e4').to('e2').up('e2').picked).toBe('e2');
  });

  it('of a piece while another one is picked moves the one he drags', () => {
    const p = player(tableOf(START)).tap('e2').down('g1').to('f3').up('f3');
    expect(p.deeds).toEqual([{ type: 'move', from: 'g1', to: 'f3', byHand: true }]);
  });
});

describe('changing his mind', () => {
  it('Escape, a lost window or a cancelled pointer let the piece go: nothing is played', () => {
    const p = player(tableOf(START)).down('e2').to('e4').letGo();
    expect(p.hand).toEqual(EMPTY_HAND);
    p.up('e4');
    expect(p.deeds).toEqual([]);
  });

  it('a piece that is only picked stays picked when the window loses its focus', () => {
    expect(player(tableOf(START)).tap('e2').letGo().picked).toBe('e2');
  });
});

describe('one pointer at a time', () => {
  it('a second finger does nothing, and the first one goes on', () => {
    const p = player(tableOf(START)).down('e2').to('e3');
    p.down('d2', 2).to('d4', 0, 0, 2).up('d4', 2);
    expect(p.deeds).toEqual([]);
    expect(p.hand.press).toMatchObject({ pointer: 1, from: 'e2', lifted: true });
    p.to('e4').up('e4');
    expect(p.deeds).toEqual([{ type: 'move', from: 'e2', to: 'e4', byHand: true }]);
  });

  it('a pointer that is not pressed moves nothing', () => {
    const p = player(tableOf(START)).to('e4').up('e4');
    expect(p.hand).toBe(EMPTY_HAND);
    expect(p.deeds).toEqual([]);
  });
});

describe('the position changes under his hand', () => {
  const e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const e4e5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

  it('a piece that may not move any more is let go, and the drop plays nothing', () => {
    const p = player(tableOf(START)).down('d2').to('d4').now(tableOf(e4));
    expect(p.hand).toEqual(EMPTY_HAND);
    p.up('d4');
    expect(p.deeds).toEqual([]);
  });

  it('a piece that is not there any more is let go', () => {
    const taken = 'rnbqkbnr/ppp1pppp/8/8/4p3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3';
    const p = player(tableOf('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')).down('e4').to('e5').now(tableOf(taken));
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('another piece on its square is not the piece he holds', () => {
    const p = player(tableOf('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')).down('a1').to('a5').now(tableOf('4k3/8/8/8/8/8/8/N3K3 w - - 0 1'));
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('a piece that still may move stays in his hand, and the drop is judged by the new position', () => {
    // the bishop could go to c4 before; now a pawn stands in its way
    const before = tableOf('4k3/8/8/8/8/8/8/4KB2 w - - 0 1');
    const later = tableOf('4k3/8/8/8/8/8/4P3/4KB2 w - - 0 1');
    const p = player(before).down('f1').to('c4').now(later);
    expect(p.lifted).toBe(true);
    p.up('c4');
    expect(p.deeds).toEqual([]);
    const q = player(before).down('f1').to('h3').now(later).up('h3');
    expect(q.deeds).toEqual([{ type: 'move', from: 'f1', to: 'h3', byHand: true }]);
  });

  it('a piece he pressed while the bot was thinking comes into his hand when the answer is there', () => {
    const p = player(locked(e4)).down('g1').to('g1', 40, -80);
    expect(p.picked).toBeNull();
    expect(p.lifted).toBe(false);
    p.now(tableOf(e4e5));
    expect(p.picked).toBe('g1');
    expect(p.lifted).toBe(true);
    p.to('f3').up('f3');
    expect(p.deeds).toEqual([{ type: 'move', from: 'g1', to: 'f3', byHand: true }]);
  });

  it('pressed early and still in place: it is picked, and a tap', () => {
    const p = player(locked(e4)).down('g1').now(tableOf(e4e5));
    expect(p.picked).toBe('g1');
    expect(p.lifted).toBe(false);
    expect(p.up('g1').picked).toBe('g1');
  });

  it('let go too early: nothing', () => {
    const p = player(locked(e4)).down('g1').to('f3').up('f3').now(tableOf(e4e5));
    expect(p.hand).toEqual(EMPTY_HAND);
    expect(p.deeds).toEqual([]);
  });

  it('a picked piece is let go when it may not move any more (the pen is on, the game is over, a step in the review)', () => {
    expect(player(tableOf(START)).tap('e2').now(locked(START)).picked).toBeNull();
    expect(player(tableOf(START)).tap('e2').now(tableOf(e4)).picked).toBeNull();
  });

  it('nothing changes while nothing is held: the same hand, so nothing is drawn again', () => {
    const p = player(tableOf(START)).now(tableOf(e4));
    expect(p.hand).toBe(EMPTY_HAND);
  });
});

describe('what may be moved', () => {
  it('nothing on a board that cannot be moved, and nothing while the pen is on', () => {
    const p = player(locked(START)).tap('e2').tap('e4').down('e2').to('e4').up('e4');
    expect(p.picked).toBeNull();
    expect(p.deeds).toEqual([]);
  });

  it('the king of a side that castles goes two squares; its own rook is no target', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(player(tableOf(fen)).down('e1').to('g1').up('g1').deeds).toEqual([{ type: 'move', from: 'e1', to: 'g1', byHand: true }]);
    const p = player(tableOf(fen)).tap('e1').tap('h1');
    expect(p.deeds).toEqual([]);
    expect(p.picked).toBe('h1');
  });
});

describe('setting up a position: any piece to any square', () => {
  const START_P = START.split(' ')[0];

  it('both colours, any square, by a tap and by a drag; what stands there is replaced', () => {
    const p = player(free(START_P)).tap('e2').tap('e5').tap('d7').tap('d8').down('h1').to('a1').up('a1');
    expect(p.deeds).toEqual([
      { type: 'move', from: 'e2', to: 'e5', byHand: false },
      { type: 'move', from: 'd7', to: 'd8', byHand: false },
      { type: 'move', from: 'h1', to: 'a1', byHand: true },
    ]);
  });

  it('off the board means gone', () => {
    const p = player(free(START_P)).down('g2').to(null).up(null);
    expect(p.deeds).toEqual([{ type: 'remove', from: 'g2' }]);
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('a new piece from beside the board is put where it is dropped', () => {
    const p = player(free(START_P)).fresh('Q').to(null, -60, 0).to('e5');
    expect(p.lifted).toBe(true);
    expect(p.hand.press).toMatchObject({ from: null, letter: 'Q', over: 'e5' });
    p.up('e5');
    expect(p.deeds).toEqual([{ type: 'place', letter: 'Q', to: 'e5' }]);
  });

  it('dropped beside the board it is not put anywhere, and a tap on it is no drag', () => {
    expect(player(free(START_P)).fresh('Q').to(null, -60, 0).up(null).deeds).toEqual([]);
    const p = player(free(START_P)).fresh('Q').to(null, 1, 1);
    expect(p.lifted).toBe(false);
    p.up(null);
    expect(p.deeds).toEqual([]);
    expect(p.hand).toEqual(EMPTY_HAND);
  });

  it('a new piece stays in the hand when the position changes under it', () => {
    const p = player(free(START_P)).fresh('Q').to('e5').now(free('8/8/8/8/8/8/8/8'));
    expect(p.lifted).toBe(true);
    expect(p.up('e5').deeds).toEqual([{ type: 'place', letter: 'Q', to: 'e5' }]);
  });
});
