// An opening for the coach: what the course teaches, how far he is in it, and what he plays there. What the course says is read
// from the course, so a change of its words breaks nothing here. The games are made up.
import { beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import type { GameRecord } from '../../src/contracts/types';
import { openingsTable } from '../../src/eval/openings';
import { OPENINGS, openingById } from '../../src/course/lines';
import { pathOf, treeOf } from '../../src/course/tree';
import { serverBook } from './book';
import { validFen } from './check';
import { setAppRoot } from './env';
import { madeUpGame } from './madeUp';
import { openingFacts, type OpeningData } from './openingFacts';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 18).getTime();
beforeAll(() => setAppRoot(fileURLToPath(new URL('../..', import.meta.url))));

const caro = openingById('caro-kann')!, tree = treeOf(caro);
/** After 1.e4 c6 2.d4 d5 3.e5 it is his move, and the course has one. */
const ADVANCE = ['e4', 'c6', 'd4', 'd5', 'e5'];
const node = tree.byPath.get(ADVANCE.join(' '))!;
const course = node.children[0].san;
const other = ['Bf5', 'c5', 'Nc6'].find((m) => m !== course)!;

const game = (id: string, daysAgo: number, third: string, over: Partial<GameRecord> = {}): GameRecord => madeUpGame({
  id, source: 'chesscom', playedAt: NOW - daysAgo * DAY, plyCount: 60, playerColor: 'black', pgn: `1. e4 c6 2. d4 d5 3. e5 ${third} 4. a3 a6 *`, ...over,
});
const games = [game('a', 1, other), game('b', 2, other, { result: 'win' }), game('c', 3, course), game('white', 4, other, { playerColor: 'white' })];
const data = (over: Partial<OpeningData> = {}): OpeningData => ({ games, analyses: {}, book: serverBook(), now: NOW, progress: {}, ...over });
const facts = (ask: Record<string, unknown>, over: Partial<OpeningData> = {}) => openingFacts(data(over), ask) as Record<string, any>;

describe('an opening of the course by its name', () => {
  const f = () => facts({ name: 'the caro kann' });

  it('what it is about, its plans and its traps, in the words of the course', () => {
    expect(f()).toMatchObject({ opening: caro.title, he_plays: 'black', starts_with: caro.start, idea: caro.idea, why: caro.why, careful: caro.careful });
    expect(f().plans).toEqual(caro.plans!.map((p) => ({ title: p.title, text: p.text, moves: p.moves })));
    expect(f().traps[0]).toMatchObject({ title: caro.traps![0].title, text: caro.traps![0].text, moves: caro.traps![0].moves.map((m) => m.san) });
    expect(f().traps[0].whose).toMatch(caro.traps![0].whose === 'yours' ? /they make the mistake/ : /he makes the mistake/);
  });

  it('how far he is in it', () => {
    const [one, two, three] = caro.lines.map((l) => l.id);
    const run = { attempts: 5, cleanRuns: 3, slips: 0 };
    const progress = {
      [one]: { id: one, ...run, learnedAt: NOW - DAY, lastAt: NOW - DAY, dueAt: NOW + 5 * DAY },
      [two]: { id: two, ...run, learnedAt: NOW - 9 * DAY, lastAt: NOW - 9 * DAY, dueAt: NOW - DAY },
      [three]: { id: three, attempts: 1, cleanRuns: 0, slips: 2, lastAt: NOW },
    };
    expect(facts({ name: 'Caro-Kann' }, { progress }).his_progress).toEqual({ lines: caro.lines.length, learned: 2, begun: 1, to_refresh_now: 1 });
    expect(f().his_progress).toEqual({ lines: caro.lines.length, learned: 0, begun: 0, to_refresh_now: 0 });
  });

  it('how his games in it went, and where he leaves the course', () => {
    expect(f().his_games).toMatchObject({ games: 3, won: 1, drawn: 0, lost: 2 });
    const left = f().his_games.where_he_leaves_the_course.find((x: { moves: string[] }) => x.moves.join(' ') === ADVANCE.join(' '));
    expect(left).toMatchObject({ games: 2, he_played: [{ san: other, games: 2 }], the_course_plays: { san: course, because: node.children[0].idea } });
  });

  it('the numbers are those of Progress; where Progress has no such opening it is said what is counted', () => {
    // it begins like a Caro-Kann and ends up as something else: Progress files it there
    const away = game('away', 5, '', { result: 'win', pgn: "1. e4 c6 2. Bc4 e5 3. Nf3 Nf6 4. d3 Bc5 *" });
    const list = [...games, away];
    const row = openingsTable(list, {}, 'all', serverBook()).find((r) => r.color === 'black' && r.family === 'Caro-Kann Defense')!;
    expect(row.games).toBe(3);
    const his = facts({ name: 'the caro kann' }, { games: list }).his_games;
    expect(his).toMatchObject({ games: row.games, won: row.wins, drawn: row.draws, lost: row.losses });
    expect(his).not.toHaveProperty('these_are');
    const slav = openingById('slav')!;
    const queens = game('queens', 6, '', { pgn: '1. d4 d5 2. Nf3 Nf6 3. e3 e6 *' });
    expect(facts({ name: slav.title }, { games: [...games, queens] }).his_games).toMatchObject({ games: 1, lost: 1, these_are: `all his games that began ${slav.start}` });
  });

  it('their first answers and what he plays against each', () => {
    const here = f().position;
    expect(here.moves).toEqual(caro.reached);
    expect(here.whose_turn).toBe('theirs');
    const root = tree.byPath.get(caro.reached.join(' '))!;
    expect(here.their_moves.map((m: { san: string }) => m.san)).toEqual(root.children.map((c) => c.san));
    expect(here.their_moves[0].he_plays.san).toBe(root.children[0].children[0].san);
    expect(validFen(here.fen)).toBe(true);
  });
});

describe('a place in an opening', () => {
  it('by its moves: the move of the course, why, and what they can answer', () => {
    const p = facts({ moves: ADVANCE }).position;
    expect(p).toMatchObject({ moves: ADVANCE, whose_turn: 'his', the_course_plays: { san: course, because: node.children[0].idea } });
    expect(p.name).toMatch(/Caro-Kann Defense: Advance/);
    expect(p.their_moves.map((m: { san: string }) => m.san)).toEqual(node.children[0].children.map((c) => c.san));
    expect(p.in_his_games).toEqual({ games: 3, he_played_most: { san: other, games: 2 }, he_played_the_course_move: 1 });
    expect(p.goes_on.map((m: { san: string }) => m.san)).toEqual(pathOf(tree.leafOf.get(node.lineIds[0])!).slice(ADVANCE.length));
  });

  it('by the name of the variation', () => {
    const f = facts({ name: 'Caro-Kann Advance variation', color: 'black' });
    expect(f.opening).toBe(caro.title);
    expect(f.position.moves).toEqual(ADVANCE);
  });

  it('moves in another order come to the same place, and a move code works too', () => {
    expect(facts({ moves: ['d2d4', 'c7c6', 'e4', 'd5', 'e5'] }).position).toMatchObject({ the_course_plays: { san: course } });
  });

  it('outside the course it says so, with the name of the opening and the position', () => {
    const f = facts({ moves: ['e4', 'e5', 'Bc4', 'a6'] });
    expect(f).toMatchObject({ in_the_course: false, name: expect.stringMatching(/Bishop's Opening/) });
    expect(validFen(f.fen)).toBe(true);
    expect(facts({ moves: ['e4', 'c6', 'a4'] })).toMatchObject({ in_the_course: false, left_it_at: { san: 'a4' }, opening: caro.title });
  });
});

describe('which opening he means', () => {
  it('his colour decides between the two sides of one opening', () => {
    expect(facts({ name: 'Sicilian', color: 'white' }).he_plays).toBe('white');
    const black = facts({ name: 'Sicilian' });
    expect(black.opening).toBe('Sicilian');
    expect(black.also_in_the_course.map((o: { he_plays: string }) => o.he_plays)).toContain('white');
  });

  it('one that is not in the course, or only on the other side of the board: his own games with it are still counted', () => {
    const two = (id: string, pgn: string) => [1, 2].map((i) => game(`${id}${i}`, i, '', { playerColor: 'white', result: i === 1 ? 'win' : 'loss', pgn }));
    const dutch = facts({ name: 'the Dutch' }, { games: two('dutch', '1. d4 f5 2. g3 Nf6 3. Bg2 g6 *') });
    expect(dutch).toMatchObject({ in_the_course: false, his_games_by_that_name: { found: 2, won: 1, lost: 1 } });
    expect(dutch.the_course_has).toHaveLength(OPENINGS.length);
    const italian = facts({ name: 'Italian' }, { games: two('italian', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 *') });
    expect(italian).toMatchObject({ in_the_course: true, he_plays: 'black', his_games_by_that_name: { found: 2, won: 1, lost: 1 } });
  });

  it('the names people use: the London is in it from the other side, the Exchange is a variation of his own opening', () => {
    expect(facts({ name: 'London' })).toMatchObject({ in_the_course: true, he_plays: 'black' });
    expect(facts({ name: 'London' }).position.name).toMatch(/London System/);
    expect(facts({ name: 'the exchange' }).opening).toBe(caro.title);
    expect(facts({ name: 'Ruy Lopez' })).toMatchObject({ opening: 'Two Knights', he_plays: 'black', position: { name: 'Ruy Lopez' } });
  });

  it('no name: what the course has, and what he plays most', () => {
    const f = facts({});
    expect(f.the_course_has.map((o: { opening: string }) => o.opening).sort()).toEqual(OPENINGS.map((o) => o.title).sort());
    expect(f.he_plays_most).toEqual({ white: ['Caro-Kann Defense: 1 game, 0 won, 0 drawn, 1 lost'], black: ['Caro-Kann Defense: 3 games, 1 won, 0 drawn, 2 lost'] });
  });

  it('calls one of the two the course begins with his own only once he has begun it', () => {
    const own = (progress: OpeningData['progress']) => facts({}, { progress }).the_course_has.filter((o: { his_main?: boolean }) => o.his_main).map((o: { opening: string }) => o.opening);
    expect(own({})).toEqual([]);
    const [first] = caro.lines;
    expect(own({ [first.id]: { id: first.id, attempts: 1, cleanRuns: 0, slips: 2, lastAt: NOW } })).toEqual([caro.title]);
  });

  it('refuses what it cannot read', () => {
    expect(() => facts({ moves: ['e4', 'Qh9'] })).toThrow(/Move 2 \(Qh9\) is not legal there/);
    expect(() => facts({ moves: 'e4' })).toThrow(/moves must be a list/);
    expect(() => facts({ name: 'x'.repeat(80) })).toThrow(/name must be a short text/);
  });
});
