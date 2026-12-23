import { describe, expect, it } from 'vitest';
import { departures, leftCourse, leftCourseIn } from './inGame';
import { game, line } from './madeUp';
import type { OpeningDef } from './types';

const CARO = {
  id: 'test-caro', side: 'black', title: 'Caro-Kann', start: '1.e4 c6', idea: '', reached: ['e4', 'c6'], main: true, style: 'solid',
  lines: [
    line('adv', 'e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4'),
    line('nc3', 'e4 c6 d4 d5 Nc3/Nd2 dxe4 Nxe4 Bf5 Ng3 Bg6'),
    line('two', 'e4 c6 Nf3 d5 Nc3 Bg4 h3 Bxf3'),
  ],
} as unknown as OpeningDef;
const ALL = [CARO];
const left = (text: string, side: 'white' | 'black' = 'black') => leftCourse(text.split(' '), side, ALL);

describe('where he left his opening in a game', () => {
  it('names the first move of his own that is not the course\'s, and what the course plays there', () => {
    const l = left('e4 c6 d4 d5 e5 Bf5 Nf3 e6')!;
    expect(l).toMatchObject({ opening: CARO, ply: 6, san: 'Bf5', course: { san: 'c5', uci: 'c6c5', idea: 'Why c5.' } });
    expect(l.fen).toBe('rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3');
    expect(l.link).toBe('/train/openings/adv?at=5');
  });

  it('is nothing when the other side left first, whatever he played after that', () => {
    expect(left('e4 c6 d4 d5 e5 c5 Bd3 e6')).toBeNull();
    expect(left('e4 c6 f4 d5')).toBeNull();
  });

  it('is nothing when he played the line to its end, or the game stopped inside it', () => {
    expect(left('e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 Bg4 Be2 a6')).toBeNull();
    expect(left('e4 c6 d4 d5 e5')).toBeNull();
  });

  it('is nothing for another opening, or the other colour', () => {
    expect(left('e4 e5 Nf3 Nc6')).toBeNull();
    expect(left('d4 d5 c4 c6')).toBeNull();
    expect(left('e4 c6 d4 d5 e5 Bf5', 'white')).toBeNull();
  });

  it('another move order that comes back to the course is not a way out', () => {
    // 2.d4 d5 3.Nc3 by way of 2.Nc3 d5 3.d4
    expect(left('e4 c6 Nc3 d5 d4 dxe4 Nxe4 Nf6')).toMatchObject({ ply: 8, san: 'Nf6', course: { san: 'Bf5' } });
    // his own detour: 5...e6 is not the course's move, and the game never comes back
    expect(left('e4 c6 d4 d5 e5 c5 dxc5 e6 Nf3 Nc6')).toMatchObject({ ply: 8, san: 'e6', course: { san: 'Nc6' } });
  });

  it('a reply the course answers the same way stays in the course', () => {
    expect(left('e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng3 Bg6')).toBeNull();
    expect(left('e4 c6 d4 d5 Nd2 e6')).toMatchObject({ ply: 6, san: 'e6', course: { san: 'dxe4', uci: 'd5e4' }, link: '/train/openings/nc3?at=5' });
  });

  it('gives the rest of the course\'s line from there, his move first, to play out on the board', () => {
    const l = left('e4 c6 d4 d5 e5 Bf5 Nf3 e6')!;
    expect(l.rest).toEqual(['c6c5', 'd4c5', 'b8c6', 'g1f3', 'c8g4']);
    expect(l.rest[0]).toBe(l.course.uci);
    // from the position of the game: after 3.Nd2 the knight takes on e4 from d2, not from c3
    expect(left('e4 c6 d4 d5 Nd2 e6')!.rest).toEqual(['d5e4', 'd2e4', 'c8f5', 'e4g3', 'f5g6']);
    // at the last move of a line there is only that move
    expect(left('e4 c6 d4 d5 e5 c5 dxc5 Nc6 Nf3 e6')!.rest).toEqual(['c8g4']);
  });

  it('reads a saved game by itself; one from a set-up position has no opening', () => {
    expect(leftCourseIn(game('1. e4 c6 2. d4 d5 3. e5 {[%clk 0:09:58]} 3... Bf5'), ALL)).toMatchObject({ san: 'Bf5' });
    expect(leftCourseIn(game('', { pgn: '[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"]\n\n1. e4 c6 2. d4 d5 3. e5 Bf5 *' }), ALL)).toBeNull();
  });
});

describe('where he left it in his last games', () => {
  const list = [
    game('1. e4 c6 2. d4 d5 3. e5 c5 4. dxc5 Nc6', { playedAt: 1 }),
    game('1. e4 c6 2. d4 d5 3. e5 Bf5', { playedAt: 2 }),
    game('1. e4 c6 2. d4 d5 3. e5 Bf5', { playedAt: 3 }),
    game('1. e4 c6 2. d4 d5 3. e5 e6', { playedAt: 4 }),
    game('1. e4 c6 2. d4 d5 3. Nc3 Nf6', { playedAt: 5 }),
    game('1. e4 c6 2. f4 d5', { playedAt: 6 }),
    game('1. e4 e5 2. Nf3', { playedAt: 7 }),
    game('1. e4 c6 2. d4 d5 3. e5 Bf5', { playedAt: 8, playerColor: 'white' }),
  ];

  it('puts the places he left most often first, with what he played there', () => {
    const d = departures(list, CARO);
    expect(d.games).toBe(6); // the games that reached the opening
    expect(d.left.map((x) => [x.node.path, x.games, x.course.san, x.played])).toEqual([
      ['e4 c6 d4 d5 e5', 3, 'c5', [{ san: 'Bf5', games: 2 }, { san: 'e6', games: 1 }]],
      ['e4 c6 d4 d5 Nc3', 1, 'dxe4', [{ san: 'Nf6', games: 1 }]],
    ]);
    expect(d.left[0].link).toBe('/train/openings/adv?at=5');
  });

  it('reads his last games only', () => {
    const d = departures(list, CARO, 3);
    expect(d.games).toBe(3); // e6, Nf6 and 2.f4
    expect(d.left.map((x) => x.games)).toEqual([1, 1]);
    // as often: the later game first
    expect(d.left[0].played[0].san).toBe('Nf6');
  });

  it('no game reached it: nothing to say', () => {
    expect(departures([], CARO)).toEqual({ games: 0, left: [] });
  });
});
