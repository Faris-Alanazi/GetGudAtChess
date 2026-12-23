// The course's replies counted with the worldwide numbers.
import { describe, expect, it } from 'vitest';
import type { WorldAnswer, WorldMove } from '../contracts/explorer';
import type { CourseNode } from './tree';
import { pctText, worldGames, worldReplies } from './world';

const mv = (uci: string, san: string, games: number): WorldMove => ({ uci, san, games, white: games, draws: 0, black: 0 });
const kid = (uci: string, san: string, also: string[] = []) => ({ uci, san, also } as unknown as CourseNode);
// after 1.e4 c6 2.d4 d5: what White plays
const AT: WorldAnswer = {
  status: 'ok', games: 1000, white: 0, draws: 0, black: 0,
  moves: [mv('b1c3', 'Nc3', 300), mv('e4e5', 'e5', 280), mv('e4d5', 'exd5', 200), mv('b1d2', 'Nd2', 100), mv('f2f3', 'f3', 60), mv('g1f3', 'Nf3', 40)],
};

describe('the course replies with worldwide numbers', () => {
  it('counts a reply with the moves the course answers the same way (3.Nd2 with 3.Nc3)', () => {
    expect(worldGames(AT, kid('b1c3', 'Nc3', ['Nd2']))).toBe(400);
    expect(worldGames(AT, kid('e4e5', 'e5'))).toBe(280);
    expect(worldGames(AT, kid('h2h4', 'h4'))).toBe(0);
  });

  it('puts the most played first and names what the course does not answer', () => {
    const r = worldReplies(AT, [kid('e4d5', 'exd5'), kid('e4e5', 'e5'), kid('b1c3', 'Nc3', ['Nd2'])]);
    expect(r.kids.map((c) => c.san)).toEqual(['Nc3', 'e5', 'exd5']);
    expect(r.others.map((m) => m.san)).toEqual(['f3', 'Nf3']);
    // f3 60 + Nf3 40 + 20 games of moves past Lichess's list (the list adds up to 980 of the 1,000)
    expect(r.otherGames).toBe(120);
  });

  it('matches a move whatever check sign it carries', () => {
    const a: WorldAnswer = { ...AT, moves: [mv('f1b5', 'Bb5+', 10)] };
    expect(worldGames(a, kid('x', 'Bb5'))).toBe(10);
  });

  it('writes shares in whole percent', () => {
    expect([pctText(300, 1000), pctText(4, 1000), pctText(0, 1000), pctText(5, 0)]).toEqual(['30', '<1', '0', '']);
  });
});
