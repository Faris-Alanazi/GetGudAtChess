import { describe, expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { game, SLIPS, type Slip } from './fixture';
import { habitWords, howItWent, lessonsSoFar, lessonTitle, nextLesson } from './next';
import type { LessonRecord } from './store';

const NOW = new Date(2026, 11, 23, 12).getTime();
const HOUR = 3_600_000, DAY = 24 * HOUR;
interface Made { slips?: Slip[]; ago: number; over?: Partial<GameRecord>; analysed?: boolean }
function shelf(all: Record<string, Made>) {
  const games: GameRecord[] = [];
  const analyses: Record<string, GameAnalysis> = {};
  for (const [id, x] of Object.entries(all)) {
    const { g, a } = game(x.slips ?? [SLIPS.intoTake], { id, source: 'chesscom', playedAt: NOW - x.ago, speed: 'rapid', plyCount: 60, ...x.over } as Partial<GameRecord>);
    games.push(g);
    if (x.analysed !== false) analyses[id] = { ...a, id, gameId: id };
  }
  return { games, analyses };
}
const lesson = (gameId: string, at: number, over: Partial<LessonRecord> = {}): LessonRecord => ({ id: gameId, gameId, at, style: 'straight', done: true, runs: [], ...over });
const pick = (all: Record<string, Made>, lessons: LessonRecord[] = []) => { const s = shelf(all); return nextLesson(s.games, s.analyses, lessons, NOW); };

describe('which game the coach goes through next', () => {
  it('the newest one he lost, with its moments', () => {
    expect(pick({ old: { ago: 3 * DAY }, last: { ago: HOUR }, won: { ago: HOUR / 2, over: { result: 'win' } } })).toMatchObject({ game: { id: 'last' }, moments: 1, last: true });
  });
  it('never a game with nothing to talk about, not analysed yet, bullet, against the bot, or older than two weeks', () => {
    const no: Record<string, Made> = {
      quiet: { ago: HOUR, slips: [] }, waiting: { ago: HOUR, analysed: false }, bullet: { ago: HOUR, over: { speed: 'bullet' } },
      bot: { ago: HOUR, over: { source: 'app' } }, old: { ago: 15 * DAY }, draw: { ago: HOUR, over: { result: 'draw' } },
    };
    for (const [id, x] of Object.entries(no)) expect(pick({ [id]: x }), id).toBeNull();
    expect(pick({})).toBeNull();
  });
  it('a finished lesson is not offered again; an older loss is, and it is no longer "the last one"', () => {
    const all = { old: { ago: 3 * DAY }, last: { ago: 2 * DAY } };
    expect(pick(all, [lesson('last', NOW - DAY)])).toMatchObject({ game: { id: 'old' }, last: false });
    expect(pick(all, [lesson('last', NOW - DAY), lesson('old', NOW - DAY)])).toBeNull();
    // begun, not finished
    expect(pick(all, [lesson('last', NOW - DAY, { done: false })])).toMatchObject({ game: { id: 'last' } });
  });
  it('right after a lesson he can go on: a game played since then first, else the loss before it', () => {
    const all = { old: { ago: 3 * DAY }, last: { ago: 2 * DAY } };
    expect(pick(all, [lesson('last', NOW - HOUR)])).toMatchObject({ game: { id: 'old' } });
    expect(pick({ ...all, fresh: { ago: HOUR / 2 } }, [lesson('last', NOW - HOUR)])).toMatchObject({ game: { id: 'fresh' }, last: true });
  });
});

describe('the name of the card', () => {
  it('says which game it is about', () => {
    expect(lessonTitle({ story: 'slip', last: true })).toBe('Learn from your last loss');
    expect(lessonTitle({ story: 'blow', last: false })).toBe('Learn from a game you lost');
    expect(lessonTitle({ story: 'draw_slip', last: true })).toBe('Learn from the win that got away');
  });
});

describe('how a game went, in one line', () => {
  it('uses the words of the rest of the app', () => {
    const { g, a } = game([SLIPS.intoTake], { termination: 'timeout' } as Partial<GameRecord>);
    expect(howItWent({ ...g, result: 'win' }, a)).toBe('You won');
    expect(howItWent({ ...g, result: 'draw' }, undefined)).toBe('A draw');
    expect(howItWent(g, undefined)).toBe('You lost');
    expect(howItWent(g, a)).not.toBe('');
    expect(howItWent(g, a)).not.toMatch(/\.$/);
  });
});

describe('what the lessons say so far', () => {
  const run = (over: Partial<LessonRecord['runs'][number]> = {}): LessonRecord['runs'][number] => ({ ply: 21, kind: 'unsafe', found: 'first', tries: 0, hint: false, ...over });
  it('nothing before he has been asked three things', () => {
    expect(lessonsSoFar([])).toBeNull();
    expect(lessonsSoFar([lesson('a', 1, { runs: [run(), run()] })])).toBeNull();
  });
  it('found, tested, and from three lessons on what came up most', () => {
    const bad = run({ found: 'shown', thinking: 'not_checked', tests: { right: 1, of: 2 } });
    const two = [lesson('a', 1, { runs: [run({ tests: { right: 2, of: 3 } }), bad] }), lesson('b', 2, { runs: [bad] })];
    expect(lessonsSoFar(two)).toEqual({ found: 1, asked: 3, habit: null, tests: { right: 4, of: 7 } });
    const { habit } = lessonsSoFar([...two, lesson('c', 3, { runs: [bad] })])!;
    expect(habit).toEqual({ kind: 'not_checked', n: 3, of: 3 });
    expect(habitWords(habit!)).toBe('you said it was safe, and it wasn\'t (3 of 3 times)');
  });
});
