// His mistakes over all his games: one kind of them, the newest or the costliest first. Made-up games only.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { findMistakes, kindName } from './findMistakes';
import { madeUpChances, madeUpGame } from './madeUp';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 18).getTime();
const made = (id: string, daysAgo: number, over: Partial<GameRecord> = {}): GameRecord =>
  madeUpGame({ id, source: 'chesscom', playedAt: NOW - daysAgo * DAY, plyCount: 60, opponentName: `opp-${id}`, ...over });

// 4.Nxe5 lets the queen come to g5: it hits the knight on e5 and the pawn on g2
const FORK = { spot: 'safe.fork' as const, best: 'Nxd4', refutation: ['d8g5'] };
const a = made('a', 1), b = made('b', 5, { speed: 'blitz' }), c = made('c', 200, { result: 'win' }), short = made('short', 0, { plyCount: 7 });
const games = [c, a, short, b];
const analyses: Record<string, GameAnalysis> = {
  a: madeUpChances(a, [52, 50, 55, 55], 25, { 1: { spot: 'better.opening', best: 'd4' }, 3: FORK }),
  b: madeUpChances(b, [52, 52, 55, 90], 20, { 3: FORK }),
  c: madeUpChances(c, [52, 52, 55, 60], 25, { 3: FORK }),
  short: madeUpChances(short, [52, 52, 55, 99], 1, { 3: FORK }),
};
analyses.a.ledger.find((e) => e.ply === 3)!.cost = 5;
const find = (ask: Record<string, unknown>, open?: string) => findMistakes({ games, analyses, book: null, now: NOW }, ask, open);
const at = (r: ReturnType<typeof find>) => r.mistakes.map((m) => `${m.game_id}:${m.ply}`);

describe('his mistakes over all his games', () => {
  it('one kind of them, the newest first, from the games his evaluation counts', () => {
    const r = find({ kind: 'safe.fork' });
    expect(r).toMatchObject({ looked_at: 'his latest 3 blitz and rapid games', found: 3, in_games: 3 });
    expect(at(r)).toEqual(['a:7', 'b:7', 'c:7']);
  });

  it('says everything needed to talk about one: the move, the better one, the reason on the board, and what it did', () => {
    const [m] = find({ kind: 'safe.fork', limit: 1 }).mistakes;
    expect(m).toMatchObject({
      game_id: 'a', when: '2026-12-22, yesterday', kind_of_game: 'rapid', his_color: 'white', opponent: 'opp-a', result: 'lost', ply: 7, move_number: 4,
      he_played: { san: 'Nxe5', words: 'knight takes on e5' }, better_move: { san: 'Nxd4' }, kind_of_mistake: 'Threat? Allowing a fork (Safe?)',
      winning_chance_lost: 30, decided_the_game: true, fen_before: expect.stringContaining('/2BnP3/'),
    });
    expect(m.what_went_wrong!.steps.join(' ')).toMatch(/queen/);
    // not the move that decided a game he won
    expect(find({ kind: 'safe.fork' }).mistakes[2]).not.toHaveProperty('decided_the_game');
  });

  it('every kind, the costliest first; one speed; since a day', () => {
    expect(at(find({ order: 'costliest' }))).toEqual(['b:7', 'c:7', 'a:7', 'a:3']);
    expect(at(find({ speed: 'rapid', order: 'costliest' }))).toEqual(['c:7', 'a:7', 'a:3']);
    const since = find({ from: '2026-12-15' });
    expect(at(since)).toEqual(['a:7', 'a:3', 'b:7']);
    expect(since.looked_at).toBe('his 2 blitz and rapid games since 2026-12-15');
    expect(find({ kind: 'chance.mate' })).toMatchObject({ found: 0, in_games: 0, mistakes: [] });
  });

  it('says so while the app is still counting his games after an update: nothing found proves nothing then', () => {
    const old = Object.fromEntries(Object.entries(analyses).map(([id, x]) => [id, id === 'a' ? x : { ...x, eventsVersion: 1 }]));
    const r = findMistakes({ games, analyses: old, book: null, now: NOW }, { kind: 'safe.fork' });
    expect(r).toMatchObject({ looked_at: 'his latest 1 blitz and rapid games', games_still_being_counted: 2, what_that_means: expect.stringContaining('still counting his games') });
    expect(find({ kind: 'safe.fork' })).not.toHaveProperty('games_still_being_counted');
  });

  it('a free piece that was a pawn is called a pawn', () => {
    const free = (bestUci: string) => kindName({ spot: 'chance.free_piece', cause: 'missed_shot', bestUci, fenBefore: 'r2qkbnr/pp2pppp/2b1P3/2Pp4/8/8/PPP2PPP/RNBQK1NR b KQkq - 0 7' });
    expect(free('f7e6')).toBe('Chance? Not taking a free pawn');
    expect(kindName({ spot: 'chance.free_piece', cause: 'missed_shot', bestUci: 'g7h6', fenBefore: 'r2qkbnr/pp2pppp/2b1P2B/2Pp4/8/8/PPP2PPP/RN1QK1NR b KQkq - 0 7' })).toBe('Chance? Not taking a free piece');
    expect(free('d8a5')).toBe('Chance? Not taking a free piece');
  });

  it('leaves out the game that is open: he is looking at that one already', () => {
    expect(at(find({ kind: 'safe.fork' }, 'a'))).toEqual(['b:7', 'c:7']);
  });

  it('only those that decided a lost game', () => {
    expect(at(find({ decided_the_game: true }))).toEqual(['a:7', 'b:7']);
    expect(find({ kind: 'better.opening', decided_the_game: true }).found).toBe(0);
  });

  it('refuses what it cannot read', () => {
    expect(() => find({ decided_the_game: 'yes' })).toThrow(/decided_the_game must be true or false/);
    expect(() => find({ kind: 'forks' })).toThrow(/kind must be one of threat.ignored, safe.mate/);
    expect(() => find({ limit: 9 })).toThrow(/limit must be a whole number from 1 to 8/);
    expect(() => find({ speed: 'bullet' })).toThrow(/speed must be one of blitz, rapid/);
  });
});
