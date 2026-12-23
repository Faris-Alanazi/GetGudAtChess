import { describe, expect, it } from 'vitest';
import { OPENINGS } from './lines';
import { expandLine } from './trainer';
import type { WorldAnswer } from '../contracts/explorer';
import { insteadOf, mistakeFen, mistakeOf100, trapAsks, trapFrom, trapId, trapSans } from './trap';
import type { CourseTrap, OpeningDef } from './types';

const moves = (text: string) => text.split(' ').map((san) => ({ san, idea: `Why ${san}.` }));
const YOURS: CourseTrap = { id: 'y', title: 'y', whose: 'yours', text: '', moves: moves('e4 c6 d4 d5 e5 c5 dxc5 Nc6 f4 e6 Nf3 Bxc5'), mistake: 9 };
const THEIRS: CourseTrap = { id: 't', title: 't', whose: 'theirs', text: '', moves: moves('e4 c6 d4 d5 e5 c5 dxc5 e6 b4 a5'), mistake: 8 };
const CARO = {
  id: 'test-trap', side: 'black', reached: ['e4', 'c6'], traps: [YOURS, THEIRS],
  lines: [{ id: 'l', opening: 'caro-kann', side: 'black', moves: moves('e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4') }],
} as unknown as OpeningDef;

describe('playing a trap', () => {
  it('his trap: he plays his own moves from memory, after the opening\'s first ones', () => {
    const plies = expandLine(YOURS.moves, 'black');
    expect(trapFrom(YOURS, CARO)).toBe(2);
    expect(trapAsks(YOURS, plies, 2)).toEqual([3, 5, 7, 9, 11]);
  });

  it('their trap: he finds the answer to his own mistake', () => {
    const plies = expandLine(THEIRS.moves, 'black');
    expect(trapAsks(THEIRS, plies, 2)).toEqual([8]); // 5.b4, right after 4...e6
    expect(plies[8].mine).toBe(false);
  });

  it('a trap that leaves the opening\'s own first moves starts where it leaves them', () => {
    const early: CourseTrap = { ...YOURS, moves: moves('e4 e5 Nf3 d6 Bc4 h6'), mistake: 5 };
    expect(trapFrom(early, CARO)).toBe(1);
  });

  it('the course says what to play instead of the mistake, when it knows the position', () => {
    expect(insteadOf(THEIRS, CARO)).toEqual({ ply: 8, san: 'Nc6', idea: 'Why Nc6.' });
    expect(insteadOf({ ...THEIRS, moves: moves('e4 c6 f4 d5 e5 Qb6 d4 Qxb2 Bxb2'), mistake: 8 }, CARO)).toBeNull();
    expect(insteadOf(YOURS, CARO)).toBeNull();
    // said already in the trap's own words
    for (const text of ['Play ...Nc6 first.', 'Play Nc6 first.', 'After 4...Nc6 all is well.']) expect(insteadOf({ ...THEIRS, text }, CARO)).toBeNull();
    // a square or another piece's move is not the move itself
    const pawn: CourseTrap = { ...THEIRS, moves: moves('e4 c6 d4 d5 e5 a5 c4 a4'), mistake: 6 };
    expect(insteadOf({ ...pawn, text: 'White is stronger on c5 and the bishop on f8 cannot take there.' }, CARO)?.san).toBe('c5');
    expect(insteadOf({ ...pawn, text: 'Play ...c5 at once.' }, CARO)).toBeNull();
  });

  it('says how many of 100 players make the mistake there, when the worldwide numbers of that position are known', () => {
    expect(mistakeFen(THEIRS)).toMatch(/^rnbqkbnr\/pp2pppp\/8\/2Pp?/); // after 4.dxc5, Black to move
    expect(mistakeFen(THEIRS).split(' ')[1]).toBe('b');
    const move = (san: string, games: number) => ({ san, uci: '', games, white: games, draws: 0, black: 0 });
    const world: WorldAnswer = { status: 'ok', games: 1000, white: 1000, draws: 0, black: 0, moves: [move('Nc6', 700), move('e6', 140)] };
    expect(mistakeOf100(THEIRS, world)).toBeCloseTo(14);
    expect(mistakeOf100(THEIRS, null)).toBeNull();
    expect(mistakeOf100(THEIRS, { ...world, moves: [move('Nc6', 700)] })).toBeNull(); // not in the list: too few to say
    expect(mistakeOf100(THEIRS, { ...world, games: 0, moves: [] })).toBeNull();
    expect(mistakeOf100(THEIRS, { ...world, games: 60, moves: [move('e6', 60)] })).toBeNull(); // "60 of 60" is no "100 of 100"
  });

  it('its progress is kept beside the lines\', under an id no line has', () => {
    expect(trapId(YOURS)).toBe('trap-y');
    for (const o of OPENINGS) for (const t of o.traps ?? []) expect(o.lines.some((l) => l.id === trapId(t))).toBe(false);
  });

  it('every trap of the course asks for something', () => {
    for (const o of OPENINGS) {
      for (const t of o.traps ?? []) {
        const plies = expandLine(t.moves, o.side);
        expect(trapSans(t).length).toBe(plies.length);
        expect(trapAsks(t, plies, trapFrom(t, o)).length, t.id).toBeGreaterThan(0);
      }
    }
  });
});
