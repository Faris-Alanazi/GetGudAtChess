// What was before this talk: the newest games, and the lessons and talks so far. Made-up players and talks only.
import { describe, expect, it } from 'vitest';
import { howItWent } from '../../../src/coach/brain/next';
import type { LessonRecord, LessonRun } from '../../../src/coach/brain/store';
import type { CoachSessionRecord } from '../session';
import { madeUpPlayer } from '../madeUp';
import { gamesPart, notesPart, pastLessons, pastTalks, talksPart, type BeforeSaved } from './before';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 23, 18).getTime();
const saved = (over: Partial<BeforeSaved> = {}): BeforeSaved => ({ games: [], analyses: {}, book: null, now: NOW, lessons: [], talks: [], notes: [], ...over });
const text = (p: { title: string; lines: string[] }) => [p.title, ...p.lines].join('\n');

const run = (over: Partial<LessonRun> = {}): LessonRun => ({ ply: 7, kind: 'allowed', found: 'first', tries: 1, hint: false, ...over }) as LessonRun;
const lesson = (gameId: string, ago: number, over: Partial<LessonRecord> = {}): LessonRecord => ({ id: gameId, gameId, at: NOW - ago, style: 'straight', done: true, runs: [run()], ...over });
const talk = (id: string, ago: number, over: Partial<CoachSessionRecord> = {}): CoachSessionRecord => ({
  id, createdAt: NOW - ago - HOUR, updatedAt: NOW - ago, model: 'x', messages: [], costUsd: 0, lastContextTokens: 0, incidents: 0, allowedSans: [], knownFens: [], mode: 'talk',
  transcript: [{ id: 'o1', role: 'owner', text: 'Why do I lose so many games?', at: NOW - ago }, { id: 'c1', role: 'coach', text: 'Mostly one big mistake.', at: NOW - ago }], ...over,
});

describe('the newest games', () => {
  it('five of them, one line each: when, which speed, against whom, how it went and why it was lost', () => {
    const p = gamesPart(saved(madeUpPlayer(NOW, 8, (i) => ({ openingFamily: 'Italian Game', playerColor: 'white', result: i === 1 ? 'win' : 'loss' }))));
    expect(p.title).toBe('Their newest games');
    expect(p.lines).toHaveLength(5);
    expect(p.lines[0]).toBe('- 23 Dec 2026, rapid with White against opp-0 (910): lost. One big mistake at move 4: Threat? Allowing a fork (Safe?). Italian Game. (game_id g0)');
    expect(p.lines[1]).toBe('- 22 Dec 2026, rapid with White against opp-1 (910): won. Italian Game. (game_id g1)');
  });

  it('says which are not analysed yet, and which were not played on chess.com', () => {
    const { games, analyses } = madeUpPlayer(NOW, 2, (i) => (i ? { source: 'app', timeControl: '600+0' } : {}));
    delete analyses.g0;
    const p = gamesPart(saved({ games, analyses }));
    expect(p.lines[0]).toBe('- 23 Dec 2026, rapid with White against opp-0 (910): lost. Not analysed yet. (game_id g0)');
    expect(p.lines[1]).toContain('(in this app: Normal game)');
  });

  it('names no move: the coach looks one up before he speaks of it', () => {
    expect(text(gamesPart(saved(madeUpPlayer(NOW, 5))))).not.toMatch(/Nxe5|knight|takes/);
  });
});

describe('lessons and talks so far', () => {
  const { games, analyses } = madeUpPlayer(NOW, 6);

  it('what the Coach page says over all lessons, and the newest five of both, one line each', () => {
    const lessons = [
      lesson('g0', 2 * HOUR, { runs: [run(), run({ found: 'shown' }), run({ found: 'later' })] }),
      lesson('g1', 3 * DAY, { done: false }),
    ];
    const p = talksPart(saved({ games, analyses, lessons, talks: [talk('talk-1', HOUR), talk('talk-2', DAY, { summary: 'We looked at forks. Come back to them next week.' }), talk('talk-3', 5 * DAY)] }));
    expect(p.title).toBe('Lessons and talks so far');
    expect(p.lines[0]).toBe('Their Coach page says: "In your lessons you found the answer yourself 3 of 4 times."');
    expect(p.lines.slice(1)).toEqual([
      '- 23 Dec 2026, a talk (talk_id talk-1). They began with: "Why do I lose so many games?"',
      `- 23 Dec 2026, a lesson: rapid against opp-0, played on 23 Dec 2026 (game_id g0). ${howItWent(games[0], analyses.g0)}. 2 of 3 found.`,
      '- 22 Dec 2026, a talk (talk_id talk-2). We looked at forks. Come back to them next week.',
      `- 20 Dec 2026, a lesson: rapid against opp-1, played on 22 Dec 2026 (game_id g1). ${howItWent(games[1], analyses.g1)}. Not finished.`,
      '- 18 Dec 2026, a talk (talk_id talk-3). They began with: "Why do I lose so many games?"',
    ]);
  });

  it('what came up most in how they were thinking, once there are lessons enough', () => {
    const lessons = [0, 1, 2].map((i) => lesson(`g${i}`, i * DAY, { runs: [run({ thinking: 'not_checked' })] }));
    expect(talksPart(saved({ games, analyses, lessons })).lines[0]).toBe('Their Coach page says: "In your lessons you found the answer yourself 3 of 3 times. What came up most: you said it was safe, and it wasn\'t (3 of 3 times)."');
  });

  it('the talk that is going on is not one of the past, and one inside a lesson belongs to the lesson', () => {
    const talks = [talk('talk-now', 0), talk('talk-l', HOUR, { mode: 'lesson' }), talk('talk-1', DAY, { mode: undefined, gameId: 'g3' }), talk('talk-p', 2 * DAY, { mode: 'play' })];
    const p = talksPart(saved({ games, analyses, talks, openTalkId: 'talk-now' }));
    expect(p.lines).toEqual([
      '- 22 Dec 2026, a talk about a game (talk_id talk-1, game_id g3). They began with: "Why do I lose so many games?"',
      '- 21 Dec 2026, a talk during a game (talk_id talk-p). They began with: "Why do I lose so many games?"',
    ]);
  });

  it('a long summary ends after a whole sentence, and a lesson whose game is gone is left out', () => {
    const long = `${'We looked at the same kind of mistake again. '.repeat(20)}`;
    const p = talksPart(saved({ games, analyses, talks: [talk('t-1', HOUR, { summary: long })], lessons: [lesson('gone', DAY)] }));
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0].length).toBeLessThan(320);
    expect(p.lines[0].endsWith('mistake again.')).toBe(true);
  });

  it('a talk in which only the coach spoke says so', () => {
    const t = talk('t-1', HOUR, { transcript: [{ id: 'c1', role: 'coach', text: 'Shall we look at move 12?', at: NOW }] });
    expect(talksPart(saved({ games, analyses, talks: [t] })).lines).toEqual(['- 23 Dec 2026, a talk (talk_id t-1). You began with: "Shall we look at move 12?" They did not answer.']);
  });

  it('nothing before the first one', () => {
    expect(talksPart(saved()).lines).toEqual([]);
  });

  it('all of them, the newest first, for the lookup', () => {
    const d = saved({ games, analyses, lessons: [lesson('g1', 3 * DAY), lesson('g0', DAY)], talks: [talk('t-1', 2 * DAY), talk('t-2', HOUR)] });
    expect(pastLessons(d).map((x) => x.game.id)).toEqual(['g0', 'g1']);
    expect(pastTalks(d).map((x) => x.id)).toEqual(['t-2', 't-1']);
  });
});

describe('the notes of the coach', () => {
  it('each with its day and its topic; none: no part', () => {
    const p = notesPart(saved({ notes: [{ id: 'n1', createdAt: NOW - DAY, status: 'active', topic: 'Piece safety', text: 'Counts attackers before moving.', gameId: 'g1', ply: 7 }] }));
    expect(p.title).toBe('Your notes from earlier talks');
    expect(p.lines).toEqual(['- 22 Dec 2026, Piece safety: Counts attackers before moving. (game_id g1, ply 7)']);
    expect(notesPart(saved()).lines).toEqual([]);
  });
});
