// The worldwide list: short counts, when it folds into one quiet line, and which rows show (the played move always
// finds a place).
import { describe, expect, it } from 'vitest';
import { noWorld, WORLD_TOP, type WorldAnswer, type WorldMove } from '../../contracts/explorer';
import { FEW_GAMES, compactCount, worldLine, worldRows } from './WorldMoves';

const mv = (uci: string, san: string, games: number): WorldMove => ({ uci, san, games, white: games, draws: 0, black: 0 });
const ok = (moves: WorldMove[]): WorldAnswer => ({
  status: 'ok', games: moves.reduce((s, m) => s + m.games, 0), white: 0, draws: 0, black: 0, moves,
});
const SIX = [mv('e2e4', 'e4', 600), mv('d2d4', 'd4', 300), mv('g1f3', 'Nf3', 50), mv('c2c4', 'c4', 30), mv('b2b3', 'b3', 15), mv('g2g3', 'g3', 5)];

describe('the worldwide list', () => {
  it('writes counts short', () => {
    expect([950, 1234, 45678, 2_300_000, 12_000_000].map(compactCount)).toEqual(['950', '1.2k', '46k', '2.3M', '12M']);
    // the start position: billions of games
    expect([3_323_000_000, 2_146_000_000, 12_500_000_000].map(compactCount)).toEqual(['3.3B', '2.1B', '13B']);
  });

  it('folds into one quiet line when there is little to say, and into nothing where nobody has been', () => {
    expect(worldLine(ok([]))).toBe('');
    // a handful of games: how many, and what was played
    expect(worldLine(ok([mv('g1f3', 'Nf3', 5), mv('f1e2', 'Be2', 1)]))).toBe('only 6 games here: Nf3 5, Be2 1');
    expect(worldLine(ok([mv('g1f3', 'Nf3', 1)]))).toBe('only 1 game here: Nf3 1');
    expect(worldLine(ok([mv('g1f3', 'Nf3', FEW_GAMES - 1)]))).toMatch(/^only 49 games here/);
    // enough games: the list
    expect(worldLine(ok([mv('g1f3', 'Nf3', FEW_GAMES)]))).toBeNull();
    expect(worldLine(ok(SIX))).toBeNull();
  });

  it('says in the same one line why there are no numbers', () => {
    expect(worldLine(noWorld('no-key'))).toMatch(/Lichess key/);
    expect(worldLine(noWorld('refused'))).toMatch(/did not accept/);
    expect(worldLine(noWorld('busy'))).toMatch(/pause/);
    expect(worldLine(noWorld('offline'))).toMatch(/could not be reached/);
  });

  it('every line is short enough for the narrow panel', () => {
    const all = [noWorld('no-key'), noWorld('refused'), noWorld('busy'), noWorld('offline'), ok([])].map((a) => worldLine(a)!);
    for (const t of all) expect(t.length, t).toBeLessThanOrEqual(46);
  });

  it('shows the most played rows, and adds the played move when it is further down', () => {
    expect(worldRows(ok(SIX), 5).shown.map((m) => m.san)).toEqual(['e4', 'd4', 'Nf3', 'c4', 'b3']);
    const far = worldRows(ok(SIX), 3, { uci: 'g2g3', san: 'g3', label: 'played' });
    expect(far.shown.map((m) => m.san)).toEqual(['e4', 'd4', 'Nf3', 'g3']);
    expect(far.missing).toBeNull();
    expect(worldRows(ok(SIX), 3, { uci: 'd2d4', san: 'd4', label: 'played' }).shown).toHaveLength(3);
  });

  it('tells "nobody has played it" from "rarely played" by whether the list is complete', () => {
    expect(worldRows(ok(SIX), 5, { uci: 'h2h4', san: 'h4', label: 'played' }).missing).toBe('never');
    const full = Array.from({ length: WORLD_TOP }, (_, i) => mv(`a2a${3 + (i % 2)}${'qrbn'[i % 4]}`, `m${i}`, 100 - i));
    expect(worldRows(ok(full), 5, { uci: 'h2h4', san: 'h4', label: 'played' }).missing).toBe('rare');
  });
});
