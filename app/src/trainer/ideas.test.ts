import { describe, expect, it } from 'vitest';
import type { SpotId } from '../contracts/types';
import type { RushPuzzle, RushTheme } from '../rush/types';
import { ideaOf, isUnsafe, MIRROR, SEARCH_IN, spotsOf, trains } from './ideas';
import { SPOT_LIST } from '../eval/spots';

const puzzle = (fen: string, solution: string[], themes: RushTheme[] = ['other']): RushPuzzle =>
  ({ id: `li:${fen}`, source: 'lichess', fen, solution, rating: 1000, themes });

describe('what a puzzle really trains', () => {
  it('checkmate, whatever else happens on the way', () => {
    // the back row: rook to e8 mates
    expect(ideaOf(puzzle('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', ['e1e8'], ['mate1', 'backRank']))).toBe('chance.mate');
  });
  it('a free piece: nothing protects what the first move takes', () => {
    expect(ideaOf(puzzle('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['d1d5', 'e8e7', 'd5e5'], ['hanging']))).toBe('chance.free_piece');
  });
  it('a fork: one piece attacks two, and takes one of them', () => {
    // knight to c7 attacks the king and the rook
    expect(ideaOf(puzzle('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7', 'e8d8', 'c7a8'], ['fork']))).toBe('chance.fork');
  });
  it('a check that wins a piece', () => {
    // the rook checks along the row, the king steps aside, the rook behind it falls
    expect(ideaOf(puzzle('4k2r/8/8/8/8/8/8/R3K3 w - - 0 1', ['a1a8', 'e8e7', 'a8h8'], ['skewer']))).toBe('chance.check');
  });
  it('taking with the right piece, when two pieces can take', () => {
    // the bishop on d5 can be taken by the pawn or by the queen; behind the queen the rook would take back
    const p = puzzle('3rk3/8/8/3b4/4P3/8/8/3QK3 w - - 0 1', ['e4d5', 'e8e7', 'd1e2'], ['hanging']);
    expect(trains(p, 'chance.wrong_piece')).toBe(true);
    expect(trains(p, 'chance.trade')).toBe(true);
  });
  it('saving an attacked piece with a calm move', () => {
    // the pawn attacks the knight; it steps back to a safe square
    const p = puzzle('4k3/8/8/8/3p4/4N3/8/4K3 w - - 0 1', ['e3c4', 'e8e7'], ['defence']);
    expect(trains(p, 'threat.ignored')).toBe(true);
    // the same knight takes the pawn's place in no danger: nothing to save
    expect(trains(puzzle('4k3/8/8/8/8/4N3/8/4K3 w - - 0 1', ['e3c4', 'e8e7'], ['quiet']), 'threat.ignored')).toBe(false);
  });
  it('nothing for a puzzle that cannot be played', () => {
    expect(ideaOf(puzzle('', []))).toBeNull();
    expect(trains(puzzle('', []), 'chance.fork')).toBe(false);
  });
});

describe('every kind of costly move has its training', () => {
  it('a broad cause from an old link stands for its precise kinds', () => {
    expect(spotsOf(['hung_piece', 'chance.fork'])).toEqual(['safe.into_take', 'safe.exposed', 'chance.fork']);
    expect(spotsOf(['missed_threat', 'threat.ignored'])).toEqual(['threat.ignored']);
    expect(['safe.into_take', 'threat.ignored', 'chance.fork', 'better.calm'].map((s) => isUnsafe(s as SpotId))).toEqual([true, true, false, false]);
  });
  it('a missed win is searched among the themes where it is found most', () => {
    for (const s of SPOT_LIST.filter((x) => x.id.startsWith('chance.'))) expect(SEARCH_IN[s.id]?.length, s.id).toBeGreaterThan(0);
  });
  it('a move that was not safe is the same trick seen from the other side', () => {
    for (const s of SPOT_LIST.filter((x) => x.id.startsWith('safe.'))) expect(MIRROR[s.id], s.id).toMatch(/^chance\./);
    expect(MIRROR['safe.fork']).toBe('chance.fork');
    expect(MIRROR['safe.mate']).toBe('chance.mate');
  });
});
