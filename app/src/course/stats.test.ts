import { describe, expect, it } from 'vitest';
import { SMALL_CARO, game } from './madeUp';
import { byCount, countGames, firstMoves, gamesAt, hisMove, meets, statsFor, timesPlayed, yourGames } from './stats';
import { treeOf } from './tree';

describe('firstMoves', () => {
  it('reads the moves without headers, clocks, side lines or move numbers', () => {
    const pgn = '[Event "x"]\n[Site "y"]\n\n1. e4 {[%clk 0:09:58]} 1... c6 {[%clk 0:09:57]} 2. d4 (2. Nf3 d5) 2... d5 $1 3. e5 1-0';
    expect(firstMoves(pgn, 10)).toEqual(['e4', 'c6', 'd4', 'd5', 'e5']);
    expect(firstMoves(pgn, 2)).toEqual(['e4', 'c6']);
  });
});

describe('counting the player\'s games', () => {
  const caro = treeOf(SMALL_CARO);
  const games = [
    game('1. e4 c6 2. d4 d5 3. e5 c5'),
    game('1. e4 c6 2. d4 d5 3. e5 Bf5'),
    game('1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5'),
    game('1. e4 c6 2. d4 d5 3. Nd2 dxe4 4. Nxe4 Bf5'),
    game('1. e4 c6 2. d4 d5 3. Nd2 c5'),
    game('1. e4 c6 2. Nf3 d5'),
    // not counted: played as White, a game with the bot, one with the coach, bullet, one from a set-up position, an empty one
    game('1. e4 c6 2. d4 d5 3. e5 c5', { playerColor: 'white' }),
    game('1. e4 c6 2. d4 d5 3. e5 c5', { source: 'app' }),
    game('1. e4 c6 2. d4 d5 3. e5 c5', { source: 'app', coached: true }),
    game('1. e4 c6 2. d4 d5 3. e5 c5', { speed: 'bullet' }),
    game('1. e4 c6 2. d4 d5', { pgn: '[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]\n\n1... c6 2. d4 d5 *' }),
    game('', { plyCount: 0 }),
  ];
  const stats = countGames(games, 'black');

  it('counts his games against people with that colour, as Progress does', () => {
    expect(gamesAt(stats, caro.byPath.get('e4 c6')!)).toBe(6);
    expect(gamesAt(stats, caro.byPath.get('e4 c6 d4 d5')!)).toBe(5);
    // a game he typed in himself was played against a person too
    expect(meets(game('1. e4 c6', { source: 'manual' }), 'black')).toBe(true);
  });

  it('counts a move with the moves the course answers the same way (3.Nd2 with 3.Nc3)', () => {
    const d5 = caro.byPath.get('e4 c6 d4 d5')!;
    const nc3 = d5.children.find((c) => c.san === 'Nc3')!;
    const e5 = d5.children.find((c) => c.san === 'e5')!;
    expect(timesPlayed(stats, nc3)).toBe(3);
    expect(timesPlayed(stats, e5)).toBe(2);
    expect(timesPlayed(stats, caro.root)).toBe(0);
  });

  it('counts a position reached by another move order', () => {
    // 3.Nd2 dxe4 4.Nxe4 and 3.Nc3 dxe4 4.Nxe4 meet in the same position
    expect(gamesAt(stats, caro.byPath.get('e4 c6 d4 d5 Nc3 dxe4 Nxe4')!)).toBe(2);
  });

  it('puts the most played replies first, ties in the written order', () => {
    const d5 = caro.byPath.get('e4 c6 d4 d5')!;
    const his = yourGames(stats);
    expect(byCount(his, d5).map((c) => c.san)).toEqual(['Nc3', 'e5', 'exd5']);
    const c6 = caro.byPath.get('e4 c6')!;
    expect(byCount(his, c6).map((c) => c.san)).toEqual(['d4', 'Nf3', 'Bc4']);
  });

  it('tells what he played where the course has his move', () => {
    const e5 = caro.byPath.get('e4 c6 d4 d5 e5')!;
    const h = hisMove(stats, e5);
    expect(h.n).toBe(2);
    expect(h.course).toBe(1);
    expect(h.top?.k).toBe(1);
    expect(hisMove(stats, caro.byPath.get('e4 c6 Bc4')!)).toEqual({ n: 0, course: 0 });
  });

  it('names the course\'s move when two of his moves are played equally often', () => {
    const tie = countGames([game('1. e4 c6 2. d4 d5 3. e5 Bf5'), game('1. e4 c6 2. d4 d5 3. e5 c5')], 'black');
    expect(hisMove(tie, caro.byPath.get('e4 c6 d4 d5 e5')!).top).toEqual({ san: 'c5', k: 1 });
  });

  it('for one opening it plays out only the games that may have reached it, and counts the same there', () => {
    const o = SMALL_CARO;
    const mixed = [...games, game('1. e4 e5 2. Nf3 Nc6'), game('1. d4 d5 2. c4 c6'), game('1. d4 c6 2. e4 d5 3. e5')];
    const s = statsFor(mixed, o);
    const all = countGames(mixed, 'black');
    for (const n of caro.byPath.values()) {
      if (n.ply >= 3) expect(gamesAt(s, n), n.path).toBe(gamesAt(all, n));
    }
    expect(gamesAt(s, caro.byPath.get('e4 c6 d4')!)).toBe(6); // 1.d4 c6 2.e4 arrives there too
    expect([...s.keys()].some((k) => k.startsWith('r1bqkbnr/pppp1ppp/2n5/4p3'))).toBe(false); // 1...e5 was left out
    // worked out once per list of games and opening
    expect(statsFor(mixed, o)).toBe(s);
    expect(statsFor(mixed, { ...o, id: 'french', reached: ['e4', 'e6'] })).not.toBe(s);
  });

  it('gives the replies list its counts from one source, with a short label (his games today)', () => {
    const counts = yourGames(stats);
    const d5 = caro.byPath.get('e4 c6 d4 d5')!;
    expect(counts.gamesAt(d5)).toBe(5);
    expect(counts.timesPlayed(d5.children.find((c) => c.san === 'Nc3')!)).toBe(3);
    expect(counts.label(44)).toBe('in your 44 games');
    expect(counts.label(1)).toBe('in your 1 game');
    expect(counts.label(0)).toBe('not met in your games yet');
  });
});
