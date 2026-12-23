// "Why do I lose?": the lost games of a period, grouped by their one reason, with true words about them.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, MoveRecord, Phase, SpotId } from '../contracts/types';
import { lossHeadline, lossReport, monthsBack } from './lossReport';

const DAY = 86_400_000;
const NOW = new Date(2027, 2, 10, 12, 0).getTime();

type Made = { game: GameRecord; analysis: GameAnalysis };
let made = 0;
/** One lost game from his chances alone (his chance at each of his turns, then at the end), 20 moves long at least. */
function lost(chances: number[], end: number, o: { spot?: SpotId; at?: number; phase?: Phase; over?: Partial<GameRecord> } = {}): Made {
  const id = `g${++made}`;
  const moves: MoveRecord[] = [];
  chances.forEach((w, i) => {
    const next = i + 1 < chances.length ? chances[i + 1] : end;
    const common = { moveNumber: i + 1, phase: o.phase ?? 'middlegame' };
    moves.push(
      { ...common, ply: 2 * i + 1, color: 'white', isPlayer: true, san: `m${i + 1}`, fenBefore: `f${i + 1}`, winBefore: w, winAfter: next } as MoveRecord,
      { ...common, ply: 2 * i + 2, color: 'black', isPlayer: false, san: 'x', fenBefore: '', winBefore: 100 - next, winAfter: 100 - next } as MoveRecord,
    );
  });
  // the costly move of the game: his biggest drop
  const drops = chances.map((w, i) => w - (chances[i + 1] ?? end));
  const ply = 2 * drops.indexOf(Math.max(...drops)) + 1;
  const game = {
    id, source: 'chesscom', playedAt: NOW - (o.at ?? 5) * DAY, speed: 'rapid', rated: true, playerColor: 'white', result: 'loss',
    termination: 'checkmate', plyCount: 40, ...o.over,
  } as GameRecord;
  const ledger = o.spot ? [{ id: `${id}:${ply}`, gameId: id, ply, spot: o.spot, cost: 30 }] : [];
  return { game, analysis: { id, gameId: id, status: 'complete', moves, ledger } as unknown as GameAnalysis };
}
const slip = (o?: Parameters<typeof lost>[2]) => lost([50, 80, 85, 30, 10], 5, o);
const blow = (o?: Parameters<typeof lost>[2]) => lost([50, 48, 12], 5, o);
const slide = (o?: Parameters<typeof lost>[2]) => lost([50, 44, 35, 24, 15, 9], 5, o);
const flag = (o: Parameters<typeof lost>[2] = {}) => lost([50, 60, 55], 52, { ...o, over: { ...o.over, termination: 'timeout' } });
const report = (list: Made[], o: Parameters<typeof lossReport>[2] = { speed: 'all' }) =>
  lossReport(list.map((x) => x.game), Object.fromEntries(list.map((x) => [x.game.id, x.analysis])), o);

describe('lossReport: every lost game gets one reason', () => {
  it('counts the four reasons, the biggest first, with their share', () => {
    const r = report([slip(), slip(), slip(), blow(), blow(), slide(), flag()]);
    expect(r.lost).toHaveLength(7);
    expect(r.groups.map((g) => [g.how, g.games.length, Math.round(g.share)])).toEqual([['slip', 3, 43], ['blow', 2, 29], ['slide', 1, 14], ['time', 1, 14]]);
  });
  it('keeps a reason with no games in the list, at 0', () => {
    expect(report([blow()]).groups.map((g) => g.games.length)).toEqual([1, 0, 0, 0]);
  });
  it('lists the newest game first', () => {
    const old = blow({ at: 20 }), fresh = blow({ at: 1 });
    expect(report([old, fresh]).lost.map((x) => x.game.id)).toEqual([fresh.game.id, old.game.id]);
  });
  it('reads only the speed and the time asked for, and only games that count', () => {
    const list = [
      slip(), slip({ over: { speed: 'blitz' } }), slip({ over: { speed: 'bullet' } }), slip({ at: 200 }),
      slip({ over: { result: 'draw' } }), slip({ over: { plyCount: 6 } }),
    ];
    expect(report(list).lost).toHaveLength(3);
    expect(report(list, { speed: 'blitz' }).lost).toHaveLength(1);
    expect(report(list, { speed: 'all', from: monthsBack(NOW, 3) }).lost).toHaveLength(2);
  });
  it('says how many lost games are not analysed yet', () => {
    const a = slip(), b = slip();
    const r = lossReport([a.game, b.game], { [a.game.id]: a.analysis }, { speed: 'all' });
    expect(r.lost).toHaveLength(1);
    expect(r.unread).toBe(1);
  });
});

describe('lossReport: the move that decided it', () => {
  it('names its kind over the games one move decided, not over all of them', () => {
    const r = report([
      slip({ spot: 'safe.fork' }), blow({ spot: 'safe.into_take' }), blow({ spot: 'chance.mate' }), blow({ spot: 'threat.ignored' }),
      slide({ spot: 'better.calm' }), flag(),
    ]);
    expect(r.decided).toHaveLength(4);
    expect(r.kinds.map((k) => [k.kind, k.n, k.share])).toEqual([['safe', 2, 50], ['chance', 1, 25], ['threat', 1, 25]]);
  });
  it('says when it happened, in the order of a game', () => {
    const r = report([blow({ phase: 'endgame' }), blow(), blow(), blow({ phase: 'opening' })]);
    expect(r.phases.map((p) => [p.phase, p.n, p.share])).toEqual([['opening', 1, 25], ['middlegame', 2, 50], ['endgame', 1, 25]]);
  });
  it('lists the games he gave up although they were not lost', () => {
    const early = lost([50, 60, 45], 38, { over: { termination: 'resignation' } });
    const right = lost([50, 60, 20], 12, { over: { termination: 'resignation' } });
    expect(report([early, right]).gaveUp.map((x) => x.game.id)).toEqual([early.game.id]);
  });
});

describe('lossHeadline: words that are true', () => {
  const many = (n: number, make: () => Made) => Array.from({ length: n }, () => make());
  const words = (s: number, b: number, m = 0, t = 0) => lossHeadline(report([...many(s, slip), ...many(b, blow), ...many(m, slide), ...many(t, flag)]));
  it('"most" only when it is most', () => {
    expect(words(12, 6)).toBe('Most of your losses were games you were winning.');
    expect(words(10, 6, 4)).toBe('Half of your losses were games you were winning.');
    expect(words(9, 6, 5)).toBe('About half of your losses were games you were winning.');
    expect(words(8, 6, 4, 2)).toBe('4 in 10 of your losses were games you were winning.');
    expect(words(7, 6, 5, 3)).toBe('1 in 3 of your losses were games you were winning.');
  });
  it('speaks about the biggest reason, whichever it is', () => {
    expect(words(2, 16, 2)).toBe('Most of your losses came from one big mistake.');
    expect(words(2, 3, 15)).toBe('Most of your losses came from many small mistakes.');
    expect(words(2, 3, 1, 14)).toBe('Most of your losses were on the clock, in a position that was fine.');
  });
  it('makes no claim from a few games', () => {
    expect(words(3, 2)).toBe('5 lost games so far. That is too few to see a pattern.');
    expect(words(1, 0)).toBe('1 lost game so far. That is too few to see a pattern.');
    expect(lossHeadline(report([]))).toBe('No lost games here.');
  });
});
