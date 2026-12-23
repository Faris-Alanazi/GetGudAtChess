// Made-up games, and a small opening, for the tests of the openings course (never his own games; the course's real
// lines may change without breaking a test).
import type { Color, GameRecord } from '../contracts/types';
import type { CourseLine, CourseMove, OpeningDef } from './types';

let next = 0;
/** A game with these moves ("1. e4 c6 2. d4"), a win with Black in rapid if nothing else is said. */
export function game(moves: string, o: Partial<GameRecord> = {}): GameRecord {
  next++;
  return {
    id: `g${next}`,
    source: 'chesscom',
    pgn: `[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n\n${moves} 1-0`,
    playedAt: next,
    timeControl: '600',
    baseSeconds: 600,
    incrementSeconds: 0,
    speed: 'rapid',
    rated: true,
    playerColor: 'black',
    playerName: 'p',
    opponentName: 'o',
    result: 'win',
    termination: 'resignation',
    plyCount: 40,
    ...o,
  };
}
/** The same game `n` times. */
export const games = (n: number, moves: string, o: Partial<GameRecord> = {}): GameRecord[] => Array.from({ length: n }, () => game(moves, o));

/** A line from its moves: "e4 c6 d4 d5 Nc3/Nd2 dxe4" (after a slash: a move the course answers the same way). */
export const line = (id: string, text: string, side: Color = 'black'): CourseLine => ({
  id, opening: 'caro-kann', side,
  moves: text.split(' ').map((t): CourseMove => {
    const [san, also] = t.split('/');
    return { san, idea: `Why ${san}.`, ...(also ? { also: [also] } : {}) };
  }),
});

export const SMALL_CARO = {
  id: 'test-caro', side: 'black', title: 'Caro-Kann', start: '1.e4 c6', idea: '', reached: ['e4', 'c6'], main: true, style: 'solid',
  lines: [
    line('adv-nf3', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4'),
    line('adv-c3', 'e4 c6 d4 d5 e5 c5 c3 Nc6'),
    line('nc3', 'e4 c6 d4 d5 Nc3/Nd2 dxe4 Nxe4 Bf5'),
    line('exchange', 'e4 c6 d4 d5 exd5 cxd5'),
    line('two', 'e4 c6 Nf3 d5'),
    line('bc4', 'e4 c6 Bc4 d5'),
  ],
} as unknown as OpeningDef;
