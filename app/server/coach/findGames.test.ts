// His games found by what he remembers of them. Made-up games only.
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { gameLabel } from '../../src/ui/games/origin';
import { dayWords, findGames } from './findGames';
import { madeUpChances, madeUpGame } from './madeUp';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 18).getTime();

const made = (id: string, daysAgo: number, over: Partial<GameRecord> = {}): GameRecord =>
  madeUpGame({ id, source: 'chesscom', playedAt: NOW - daysAgo * DAY, plyCount: 60, rated: true, opponentName: `opp-${id}`, opponentRating: 1000, playerRating: 1010, ...over });

// lost: one big mistake (his 4th turn), a win that got away, out of time, resigned with a fair position, not analysed yet
const blow = made('blow', 1);
const slip = made('slip', 3, { speed: 'blitz', opponentName: 'Quick_Rook', opponentRating: 1200 });
const time = made('time', 10, { speed: 'blitz', termination: 'timeout' });
const quit = made('quit', 40, { termination: 'resignation' });
const fresh = made('fresh', 0, { speed: 'bullet', openingFamily: 'Italian Game' });
const won = made('won', 2, { result: 'win', playerColor: 'black', pgn: '1. e4 c6 2. d4 d5 3. e5 c5 *', openingName: 'Caro Kann Defense Advance Variation', openingFamily: 'Caro Kann Defense' });
const drawn = made('drawn', 5, { result: 'draw', source: 'app', botLevel: 3, opponentName: 'Bot level 3' });
const games = [quit, blow, fresh, drawn, slip, won, time];
const analyses: Record<string, GameAnalysis> = {
  blow: madeUpChances(blow, [52, 52, 55, 55], 15, { 3: { spot: 'safe.fork', best: 'Nxd4', refutation: ['d8g5'] } }),
  slip: madeUpChances(slip, [50, 80, 85, 82], 20, { 3: { spot: 'chance.free_piece', best: 'Nxd4' } }),
  time: madeUpChances(time, [50, 55, 60, 58], 60),
  quit: madeUpChances(quit, [50, 48, 46, 44], 42),
  won: { ...madeUpChances(won, [50, 60, 70], 80), summary: { accuracy: 91 } as GameAnalysis['summary'] },
  drawn: { ...madeUpChances(drawn, [50, 50, 50, 50], 50), summary: { accuracy: 60 } as GameAnalysis['summary'] },
};
const find = (ask: Record<string, unknown>) => findGames({ games, analyses, book: null, now: NOW }, ask);
const ids = (ask: Record<string, unknown>) => find(ask).games.map((g) => g.game_id);

describe('his games, found by what he remembers', () => {
  it('without a wish: the newest first, with how all of them went', () => {
    expect(find({})).toMatchObject({ found: 7, won: 1, drawn: 1, lost: 5 });
    expect(ids({})).toEqual(['fresh', 'blow', 'won', 'slip', 'drawn', 'time', 'quit']);
    expect(ids({ limit: 2 })).toEqual(['fresh', 'blow']);
    expect(ids({ order: 'oldest', limit: 1 })).toEqual(['quit']);
  });

  it('tells about a game what a person would: when, against whom, how it went and why it was lost', () => {
    expect(find({ result: 'lost', limit: 2 }).games).toEqual([
      expect.objectContaining({ game_id: 'fresh', when: '2026-12-23, today', result: 'lost', analysed: false, counts_in_his_evaluation: false }),
      expect.objectContaining({
        game_id: 'blow', when: '2026-12-22, yesterday', kind: 'rapid', his_color: 'white', opponent: 'opp-blow (1000)', his_rating: 1010, result: 'lost', his_accuracy: 80,
        why_he_lost: 'One big mistake', the_move: { ply: 7, move_number: 4, san: 'Nxe5', words: 'knight takes on e5', kind_of_mistake: 'Threat? Allowing a fork (Safe?)' },
      }),
    ]);
    expect(find({ opponent: 'bot' }).games[0]).toMatchObject({ game_id: 'drawn', where: gameLabel(drawn), result: 'drawn' });
    expect(find({ opponent: 'bot' }).games[0]).not.toHaveProperty('why_he_lost');
  });

  it('by speed, colour, opponent and opening, in his own spelling', () => {
    expect(ids({ speed: 'blitz' })).toEqual(['slip', 'time']);
    expect(ids({ color: 'black' })).toEqual(['won']);
    expect(ids({ opponent: 'quick_rook' })).toEqual(['slip']);
    expect(ids({ opening: 'caro-kann' })).toEqual(['won']);
    expect(ids({ opening: 'the Caro Kann, advance' })).toEqual(['won']);
    expect(ids({ opening: 'italian' })).toEqual(['fresh']);
    expect(ids({ opening: 'dutch' })).toEqual([]);
  });

  it('an opening is the one the pages file the game under; the longer name of chess.com is read only for a variation', () => {
    const list = [
      made('a', 9, { openingFamily: 'Ponziani Opening', openingName: 'Ponziani Opening' }), made('b', 8, { openingFamily: 'Ponziani Opening', result: 'win' }),
      made('c', 7, { openingFamily: 'Italian Game', openingName: 'Italian Game: Ponziani Countergambit' }), made('d', 6, { openingFamily: 'Ponziani Opening', speed: 'bullet' }),
    ];
    const ask = (opening: string) => findGames({ games: list, analyses: {}, book: null, now: NOW }, { opening });
    expect(ask('Ponziani')).toMatchObject({ found: 3, won: 1, lost: 2, on_his_progress_page: { games: 2, won: 1, drawn: 0, lost: 1 } });
    expect(ask('ponziani countergambit')).toMatchObject({ found: 1, lost: 1 });
    // all of them count there: one number, not two
    expect(ask('ponziani countergambit')).not.toHaveProperty('on_his_progress_page');
    expect(find({})).not.toHaveProperty('on_his_progress_page');
  });

  it('runs of wins and losses: a draw ends one, the bot is no opponent, and the latest one is named when two are as long', () => {
    const row = (results: string, over: (i: number) => Partial<GameRecord> = () => ({})) => [...results].map((r, i) =>
      made(`${i}`, results.length - i, { result: r === 'w' ? 'win' : r === 'd' ? 'draw' : 'loss', ...over(i) }));
    const ask = (list: GameRecord[], input = {}) => (findGames({ games: list, analyses: {}, book: null, now: NOW }, input) as { in_a_row?: unknown }).in_a_row;
    expect(ask(row('wwlwdwwll'))).toEqual({ most_wins: { games: 2, from: '2026-12-19', to: '2026-12-20' }, most_losses: { games: 2, from: '2026-12-21', to: '2026-12-22' }, now: '2 lost' });
    expect(ask(row('www'))).toMatchObject({ most_wins: { games: 3 }, most_losses: { games: 0 }, now: '3 won' });
    expect(ask(row('wwwl', (i) => (i === 1 ? { source: 'app', botLevel: 3 } : {})))).toMatchObject({ most_wins: { games: 2 }, now: '1 lost' });
    // one speed by itself, and nothing where only the won ones are asked for
    expect(ask(row('wlwlw', (i) => ({ speed: i % 2 ? 'blitz' : 'rapid' })), { speed: 'rapid' })).toMatchObject({ most_wins: { games: 3 } });
    expect(ask(row('wwl'), { result: 'won' })).toBeUndefined();
    expect(ask(row('w'))).toBeUndefined();
  });

  it('whom he met more than once, and who beat him most', () => {
    const met = (names: string, results: string) => [...names].map((n, i) => made(`${i}`, i, { opponentName: n, result: results[i] === 'w' ? 'win' : 'loss' }));
    const ask = (list: GameRecord[], input = {}) => findGames({ games: list, analyses: {}, book: null, now: NOW }, input);
    expect(ask(met('aaabbcd', 'wwlllll'))).toMatchObject({
      met_most: [{ opponent: 'a', games: 3, won: 2, drawn: 0, lost: 1 }, { opponent: 'b', games: 2, lost: 2 }], lost_to_most: [{ opponent: 'b', lost: 2 }],
    });
    expect(ask(met('abcd', 'wlwl'))).not.toHaveProperty('met_most');
    expect(ask(met('aab', 'lll'), { opponent: 'a' })).not.toHaveProperty('met_most');
  });

  it('by day: the first and the last one count', () => {
    expect(ids({ from: '2026-12-20', to: '2026-12-22' })).toEqual(['blow', 'won', 'slip']);
    expect(ids({ to: '2026-11-30' })).toEqual(['quit']);
  });

  it('by the reason of a loss, and by the kind of move that decided it', () => {
    expect(ids({ lost_by: 'one_big_mistake' })).toEqual(['blow']);
    expect(ids({ lost_by: 'was_winning' })).toEqual(['slip']);
    expect(ids({ lost_by: 'out_of_time' })).toEqual(['time']);
    expect(ids({ lost_by: 'gave_up' })).toEqual(['quit']);
    expect(ids({ decided_by: 'safe' })).toEqual(['blow']);
    expect(ids({ decided_by: 'chance' })).toEqual(['slip']);
    // a lost game that is not analysed has no reason yet: said, not hidden
    expect(find({ lost_by: 'was_winning' })).toMatchObject({ found: 1, lost_games_not_analysed_yet: 1 });
    expect(find({ speed: 'blitz', lost_by: 'was_winning' })).not.toHaveProperty('lost_games_not_analysed_yet');
  });

  it('the best and the worst played ones, among those that count', () => {
    expect(ids({ order: 'most_accurate', limit: 1 })).toEqual(['won']);
    expect(ids({ order: 'least_accurate' })).not.toContain('fresh');
    expect(ids({ order: 'strongest_opponent', limit: 1 })).toEqual(['slip']);
  });

  it('refuses what it cannot read, and says what it can', () => {
    expect(() => find({ result: 'win' })).toThrow('result must be one of won, drawn, lost.');
    expect(() => find({ from: 'last week' })).toThrow(/from must be a day like 2026-12-23/);
    expect(() => find({ from: '2026-02-31' })).toThrow(/from must be a day/);
    expect(() => find({ limit: 50 })).toThrow(/limit must be a whole number from 1 to 20/);
    expect(() => find({ opening: 7 })).toThrow(/opening must be a short text/);
  });
});

describe('when something was', () => {
  it('in days, as he would say it', () => {
    const at = (d: number, h = 12) => dayWords(new Date(2026, 11, d, h).getTime(), NOW);
    expect([at(23, 1), at(22, 23), at(20), at(1)]).toEqual(['2026-12-23, today', '2026-12-22, yesterday', '2026-12-20, 3 days ago', '2026-12-01, 22 days ago']);
  });
});
