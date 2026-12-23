import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import {
  bestOf, endOf, enough, findSlip, listOf, mateStart, MATES, nextTask, spotOf, stateOf, stepsFrom, tasksOf, WIN_VERSION, WINIT,
  type WinCheck, type WinResult, type WinTask,
} from './winit';

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 22, 12).getTime();

/** A made-up game from his chances alone: his chance at each of his turns, then at the end. He plays White. */
function game(chances: number[], end: number, over: Partial<GameRecord> = {}, id = 'g1'): { g: GameRecord; a: GameAnalysis } {
  const moves: MoveRecord[] = [];
  chances.forEach((w, i) => {
    const next = i + 1 < chances.length ? chances[i + 1] : end;
    const last = i + 1 === chances.length;
    moves.push({ ply: 2 * i + 1, moveNumber: i + 1, color: 'white', isPlayer: true, san: `m${i + 1}`, fenBefore: `f${i + 1}`, phase: 'middlegame', winBefore: w, winAfter: next } as MoveRecord);
    // a stalemate he gave: his move is the last of the game
    if (!(last && over.termination === 'stalemate')) moves.push({ ply: 2 * i + 2, moveNumber: i + 1, color: 'black', isPlayer: false, san: 'x', fenBefore: '', phase: 'middlegame', winBefore: 100 - next, winAfter: 100 - next } as MoveRecord);
  });
  return {
    g: { id, result: 'loss', termination: 'checkmate', playerColor: 'white', playedAt: NOON - 10 * DAY, ...over } as GameRecord,
    a: { id, gameId: id, moves, ledger: [] } as unknown as GameAnalysis,
  };
}
const check = (gameId: string, ply: number, win: number, version = WIN_VERSION): WinCheck => ({ id: gameId, version, checkedAt: 1, ply, win });

describe('the win that got away: where he plays on', () => {
  it('is the turn before it slipped', () => {
    const { g, a } = game([50, 80, 88, 40, 20], 5);
    expect(spotOf(g, a)).toEqual({ gameId: 'g1', ply: 5, fen: 'f3', color: 'white', moveNumber: 3, chance: 88, stalemate: false });
  });
  it('goes back to his last clearly winning turn when the big drop came later', () => {
    // 80, 82, 76, then 72 → 30: at 72 "you were clearly winning" would not be true any more
    const { g, a } = game([80, 82, 76, 72, 30, 10], 5);
    expect(spotOf(g, a)).toMatchObject({ ply: 5, fen: 'f3', chance: 76 });
  });
  it('is the last move of a game he drew by giving stalemate', () => {
    const { g, a } = game([50, 90, 97, 98], 50, { result: 'draw', termination: 'stalemate' });
    expect(spotOf(g, a)).toMatchObject({ ply: 7, chance: 98, stalemate: true });
  });
  it('a stalemate in a level game is no missed win', () => {
    const { g, a } = game([50, 52, 50], 50, { result: 'draw', termination: 'stalemate' });
    expect(spotOf(g, a)).toBeNull();
  });
  it('there is none in a game he won, or was never winning', () => {
    const won = game([50, 80, 88, 40, 90], 100, { result: 'win' });
    expect(spotOf(won.g, won.a)).toBeNull();
    const level = game([50, 60, 40], 5);
    expect(spotOf(level.g, level.a)).toBeNull();
  });
});

describe('the list', () => {
  const one = game([50, 80, 88, 40], 5, { playedAt: NOON - 3 * DAY }, 'a');
  const two = game([50, 80, 85, 30], 5, { playedAt: NOON - 1 * DAY }, 'b');
  const three = game([50, 90, 97, 98], 50, { result: 'draw', termination: 'stalemate', playedAt: NOON - 2 * DAY }, 'c');
  const games = [one.g, two.g, three.g];
  const analyses = { a: one.a, b: two.a, c: three.a };

  it('only holds what the engine has looked at a second time and still calls clearly winning', () => {
    expect(tasksOf(games, analyses, [])).toEqual({ tasks: [], waiting: 3 });
    const { tasks, waiting } = tasksOf(games, analyses, [check('a', 5, 81), check('b', 5, 71), check('c', 7, 99)]);
    expect(waiting).toBe(0);
    expect(tasks.map((t) => [t.id, t.chance])).toEqual([['stalemate:c', 99], ['game:a', 81]]);
  });
  it('a look at another move, or by older rules, does not count', () => {
    expect(tasksOf(games, analyses, [check('a', 3, 90), check('b', 5, 90, WIN_VERSION - 1)])).toEqual({ tasks: [], waiting: 3 });
  });
});

describe('when a game comes back', () => {
  const task: WinTask = { id: 'game:a', kind: 'game', fen: 'x', color: 'white', gameId: 'a', chance: 80 };
  const result = (at: number, over: Partial<WinResult>): WinResult => ({ id: `game:a:${at}`, task: 'game:a', at, won: false, how: 'gone', moves: 3, takebacks: 0, ...over });

  it('a won one leaves for a month, one won with a move taken back for a week, a lost one until tomorrow', () => {
    const back = (r: WinResult) => Math.round((stateOf(task, [r], NOON).backAt! - NOON) / DAY);
    expect(back(result(NOON, { won: true, how: 'mate' }))).toBe(30);
    expect(back(result(NOON, { won: true, how: 'enough', takebacks: 1 }))).toBe(7);
    expect(stateOf(task, [result(NOON, {})], NOON)).toMatchObject({ open: false });
    expect(stateOf(task, [result(NOON, {})], new Date(2026, 11, 23, 0, 5).getTime())).toMatchObject({ open: true });
  });
  it('the newest result counts', () => {
    const rs = [result(NOON - 5 * DAY, { won: true, how: 'mate' }), result(NOON - 2 * DAY, {})];
    expect(stateOf(task, rs, NOON)).toMatchObject({ open: true, last: { won: false } });
    expect(stateOf(task, [...rs].reverse(), NOON)).toMatchObject({ open: true });
  });
  it('the next one: a lost one that is back, then the newest game never tried, then a won one after its month', () => {
    const t = (id: string): WinTask => ({ ...task, id });
    const tasks = [t('new1'), t('won'), t('lost'), t('new2')];
    const rs = [{ ...result(NOON - 40 * DAY, { won: true, how: 'mate' as const }), task: 'won' }, { ...result(NOON - 2 * DAY, {}), task: 'lost' }];
    const order: string[] = [];
    let left = tasks;
    while (left.length) { const n = nextTask(left, rs, NOON); if (!n) break; order.push(n.id); left = left.filter((x) => x !== n); }
    expect(order).toEqual(['lost', 'new1', 'new2', 'won']);
    expect(nextTask([t('lost')], [{ ...result(NOON, {}), task: 'lost' }], NOON)).toBeNull();
  });
  it('the list: what can be played now, then what he lost today; won games rest beside it', () => {
    const t = (id: string): WinTask => ({ ...task, id });
    const rs = [
      { ...result(NOON - 60_000, {}), task: 'lostToday' }, { ...result(NOON - 3 * DAY, { won: true, how: 'mate' as const }), task: 'wonNow' },
      { ...result(NOON - 2 * DAY, { won: true, how: 'enough' as const, takebacks: 1 }), task: 'wonHelped' },
    ];
    const { list, resting } = listOf([t('lostToday'), t('wonNow'), t('new'), t('wonHelped')], rs, NOON);
    expect(list.map((x) => x.task.id)).toEqual(['new', 'lostToday']);
    expect(resting.map((x) => x.task.id)).toEqual(['wonHelped', 'wonNow']); // the first to come back stands first
    expect(nextTask([t('lostToday')], rs, NOON)).toBeNull();
  });
  it('the fewest moves he has needed: only mates, and only without a move taken back', () => {
    const rs = [
      result(1, { won: true, how: 'mate', moves: 14 }), result(2, { won: true, how: 'mate', moves: 11 }), result(3, { won: true, how: 'mate', moves: 6, takebacks: 2 }),
      result(4, { won: true, how: 'enough', moves: 5 }), result(5, { moves: 2 }),
    ];
    expect(bestOf('game:a', rs)).toBe(11);
    expect(bestOf('mate:rook', rs)).toBeNull();
  });
});

describe('the end of a game he plays on', () => {
  const end = (fen: string, moves: string[], color: 'white' | 'black') => endOf(fen, stepsFrom(fen, moves), color);
  it('mate, by him or against him', () => {
    expect(end('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'], 'white')).toEqual({ won: true, how: 'mate' });
    expect(end('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'], 'black')).toEqual({ won: false, how: 'mated' });
  });
  it('stalemate, too few pieces, fifty moves, and the same position three times', () => {
    expect(end('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', ['c1c7'], 'white')).toEqual({ won: false, how: 'stalemate' });
    expect(end('8/8/8/3k4/3R4/8/8/K7 b - - 0 1', ['d5d4'], 'white')).toEqual({ won: false, how: 'material' });
    expect(end('8/8/8/3k4/8/8/8/K6R w - - 99 80', ['h1h2'], 'white')).toEqual({ won: false, how: 'fifty' });
    const shuffle = ['a1b1', 'd5d4', 'b1a1', 'd4d5', 'a1b1', 'd5d4', 'b1a1', 'd4d5'];
    expect(end('8/8/8/3k4/8/8/8/K6R w - - 0 1', shuffle, 'white')).toEqual({ won: false, how: 'repetition' });
    expect(end('8/8/8/3k4/8/8/8/K6R w - - 0 1', shuffle.slice(0, 7), 'white')).toBeNull();
  });
});

describe('the judge', () => {
  it('names the turn that lost the most since he was last clearly winning, and looks no further back', async () => {
    const chance: Record<string, number> = { t0: 99, t1: 90, t2: 84, t3: 71, t4: 66 };
    const asked: string[] = [];
    const look = async (f: string) => { asked.push(f); return chance[f]; };
    // 84 → 71 → 66 → 52: the first of the three cost 13, the last 14
    expect(await findSlip(['t0', 't1', 't2', 't3', 't4'], 52, look)).toEqual({ turn: 4, before: 66, after: 52 });
    expect(asked).toEqual(['t4', 't3', 't2']);
    expect(await findSlip(['t0', 't1', 't2', 't3', 't4'], 58, look)).toEqual({ turn: 2, before: 84, after: 71 });
  });
  it('one move: that one', async () => {
    expect(await findSlip(['t0'], 20, async () => 82)).toEqual({ turn: 0, before: 82, after: 20 });
  });
  it('stops looking back after a while', async () => {
    let n = 0;
    await findSlip(Array.from({ length: 40 }, (_, i) => `f${i}`), 50, async () => { n++; return 65; });
    expect(n).toBe(WINIT.lookBack);
  });
  it('"That\'s enough" only when it is decided twice in a row, after some moves of his own', () => {
    expect(enough([96, 97, 98, 97, 99])).toBe(true);
    expect(enough([99, 99, 99, 99])).toBe(false);
    expect(enough([96, 97, 98, 94, 99])).toBe(false);
    expect(enough([80, 85, 90, 96, 95])).toBe(true);
  });
});

describe('the basic mates', () => {
  it('start from a legal position with a bare king in the middle, nothing to take, and no mate at once', () => {
    let a = 7;
    const rng = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
    for (const m of MATES) {
      const seen = new Set<string>();
      for (let i = 0; i < 80; i++) {
        const fen = mateStart(m, rng);
        seen.add(fen);
        const c = new Chess(fen);
        expect(c.turn(), fen).toBe('w');
        const other = new Chess(fen.replace(' w ', ' b '));
        expect(other.inCheck(), fen).toBe(false);
        expect(other.moves({ verbose: true }).some((x) => x.captured), fen).toBe(false);
        expect(c.moves().some((x) => x.endsWith('#')), fen).toBe(false);
        expect(fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').split('').sort().join(''), fen).toBe({ queen: 'KQk', rook: 'KRk', rooks: 'KRRk' }[m]);
      }
      expect(seen.size, m).toBeGreaterThan(40);
    }
  });
});
