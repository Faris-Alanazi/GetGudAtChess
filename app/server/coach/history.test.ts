// get_history: what was before, for the open talk: training days, lessons, talks with their lines, lines of the openings course.
// Made-up data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LessonRecord, LessonRun } from '../../src/coach/brain/store';
import { fingerprint, positionKey, type Book } from '../../src/core/openings';
import { openingById } from '../../src/course/lines';
import { playOut } from '../../src/course/walk';
import type { TrainerAnswer } from '../../src/trainer/types';
import { save, setDataDir } from './data';
import { historyOf, type HistoryData } from './history';
import { madeUpPlayer } from './madeUp';
import { newSession, sessionRows, type CoachSessionRecord, type TranscriptLine } from './session';
import { runTool } from './tools';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 23, 18).getTime();
const { games, analyses } = madeUpPlayer(NOW, 6);
const NOTHING: HistoryData = {
  games, analyses, book: null, now: NOW, days: [], doses: [], answers: [], runs: [], looks: [], wins: [], lessons: [], talks: [], progress: {},
};
const ask = (input: Record<string, unknown>, over: Partial<HistoryData> = {}) => historyOf({ ...NOTHING, ...over }, input) as Record<string, any>;
const answer = (i: number, over: Partial<TrainerAnswer> = {}): TrainerAnswer => ({ id: `a${i}`, at: NOW - i * MIN, mode: 'today', kind: 'puzzle', itemId: `li:${i}`, ok: true, ms: 4000, rating: 900, ...over });

describe('training', () => {
  const days = [
    { id: '2026-12-23', ms: 12 * MIN, parts: { coach: 5 * MIN, mix: 7 * MIN }, done: ['coach' as const] },
    { id: '2026-12-20', ms: 30 * MIN, parts: { mix: 30 * MIN }, done: ['mix' as const] },
    { id: '2026-11-01', ms: 30 * MIN, parts: { mix: 30 * MIN }, done: ['mix' as const] },
  ];

  it('day by day, the newest first: the minutes, the parts, and how much was right in each training', () => {
    const answers = [answer(1), answer(2, { ok: false }), answer(3, { kind: 'safe', itemId: 'safe:g1:7', safe: false, said: false }), answer(4, { at: NOW - 3 * DAY, itemId: 'own:g1:7' })];
    const r = ask({ what: 'training' }, { days, answers });
    expect(r.days).toEqual([
      { day: '2026-12-23', trained: '12 of 30 minutes', parts: { 'With the coach': '5 minutes', 'Mixed questions': '7 minutes' }, right: { Puzzles: '1 of 2', 'Safe or not?': '1 of 1' } },
      { day: '2026-12-20', trained: '30 of 30 minutes', done: true, parts: { 'Mixed questions': '30 minutes' }, right: { 'My mistakes': '1 of 1' } },
    ]);
    expect(r.span).toBe('2026-12-10 to 2026-12-23');
  });

  it('a rush, board vision and a game of Win it on their day', () => {
    const r = ask({ what: 'training' }, {
      runs: [{ id: 'r1', at: NOW - DAY, mode: 'clock3', focus: [], score: 9, strikes: 3, ms: 1, items: [], start: 800 }, { id: 'r0', at: NOW - DAY, mode: 'clock3', focus: [], score: 60, strikes: 3, ms: 1, items: [] }],
      looks: [1, 2, 3].map((i) => ({ id: `v${i}`, at: NOW - DAY, look: 'attacks', gameId: 'g', ply: i, fen: '', answer: 1, found: 1, missed: 0, wrong: 0, ms: 3000, level: 1, source: 'drill' })),
      wins: [{ id: 'w1', task: 'game:g1', at: NOW - DAY, won: false, how: 'gone', moves: 12, takebacks: 0 }, { id: 'w2', task: 'mate:queen', at: NOW - DAY, won: true, how: 'mate', moves: 9, takebacks: 0 }],
    });
    expect(r.days).toEqual([{ day: '2026-12-22', puzzle_rush: ['9 solved in 3 minutes'], board_vision_answers: 3, win_it: ['a won game that got away: not won', 'checkmate with a queen: won in 9 moves'] }]);
  });

  it('a span of his own, both days counted; nothing there is said in words', () => {
    expect(ask({ what: 'training', from: '2026-10-01', to: '2026-11-01' }, { days }).days.map((d: { day: string }) => d.day)).toEqual(['2026-11-01']);
    expect(ask({ what: 'training' })).toMatchObject({ days: [], note: 'The app has no training of these days.' });
  });

  it('a round from before the days had 30 minutes counts as done, as on the page', () => {
    expect(ask({ what: 'training' }, { days, doses: [{ at: NOW - 2 * DAY }, { at: NOW }] }).days.map((d: any) => [d.day, d.trained, d.done])).toEqual([
      ['2026-12-23', '12 of 30 minutes', true], ['2026-12-21', 'the round of the day', true], ['2026-12-20', '30 of 30 minutes', true],
    ]);
  });

  it('says since when the app counts: a day before that is not "nothing was done"', () => {
    const lately = { days: [days[0]], answers: [answer(1, { at: NOW - DAY })] };
    expect(ask({ what: 'training' }, lately).note).toBe('The app counts single answers since 2026-12-22, and minutes since 2026-12-23. What was trained before that may be missing here.');
    expect(ask({ what: 'training', from: '2026-12-22' }, lately).note).toBe('The app counts minutes since 2026-12-23. What was trained before that may be missing here.');
    expect(ask({ what: 'training', from: '2026-12-23' }, lately).note).toBeUndefined();
  });
});

const run = (over: Partial<LessonRun> = {}): LessonRun => ({ ply: 7, kind: 'allowed', spot: 'safe.fork', found: 'first', tries: 1, hint: false, ...over }) as LessonRun;
const lessons: LessonRecord[] = [
  { id: 'g0', gameId: 'g0', at: NOW - HOUR, style: 'roast', done: true, runs: [run({ mind: 'safe', words: 'I thought nothing could take it', thinking: 'not_checked' }), run({ ply: 5, found: 'shown', tries: 2, hint: true, mind: 'fast', thinking: 'rushed' })] },
  { id: 'g3', gameId: 'g3', at: NOW - 9 * DAY, style: 'straight', done: false, runs: [run()] },
];

let line = 0;
const said = (role: TranscriptLine['role'], text: string, over: Partial<TranscriptLine> = {}): TranscriptLine => ({ id: `l${line++}`, role, text, at: NOW - DAY, ...over });
const talk = (id: string, at: number, transcript: TranscriptLine[], over: Partial<CoachSessionRecord> = {}): CoachSessionRecord => ({
  id, createdAt: at, updatedAt: at, model: 'x', messages: [], transcript, costUsd: 0, lastContextTokens: 0, incidents: 0, allowedSans: [], knownFens: [], mode: 'talk', ...over,
});

describe('lessons', () => {
  it('every lesson in one row, and what came up most over all of them', () => {
    const r = ask({ what: 'lessons' }, { lessons });
    expect(r.lessons).toEqual([
      { game_id: 'g0', when: '2026-12-23', game: 'rapid against opp-0, played on 23 Dec 2026', how_it_went: 'You left the game', finished: true, found: '1 of 2' },
      { game_id: 'g3', when: '2026-12-14', game: 'rapid against opp-3, played on 21 Dec 2026', how_it_went: 'You left the game', finished: false, found: '1 of 1' },
    ].map((x) => ({ ...x, how_it_went: expect.any(String) })));
    expect(r.over_all_lessons).toMatch(/^In your lessons you found the answer yourself 2 of 3 times\./);
  });

  it('one of them: every moment, what he had in mind in his own words, what it showed and how he found it', () => {
    const inside = talk('in-lesson', NOW - HOUR, [said('owner', 'But I can take back'), said('coach', 'You can, and then you are a pawn down.')], { mode: 'lesson', gameId: 'g0' });
    const r = ask({ what: 'lessons', id: 'g0' }, { lessons, talks: [inside] });
    expect(r.moments).toEqual([
      { move_number: 4, ply: 7, kind: 'Threat? Allowing a fork (Safe?)', he_had_in_mind: 'I thought nothing could take it', it_showed: "You said it was safe, and it wasn't", found: 'at the first try' },
      { move_number: 3, ply: 5, kind: 'Threat? Allowing a fork (Safe?)', he_had_in_mind: 'I played fast', it_showed: 'You played fast with time on your clock', found: 'the answer was shown to him', with_a_hint: true },
    ]);
    expect(r.said_in_it).toEqual([{ who: 'player', said: 'But I can take back' }, { who: 'you', said: 'You can, and then you are a pawn down.' }]);
  });

  it('a lesson that is not there says how to find one', () => {
    expect(() => ask({ what: 'lessons', id: 'nope' }, { lessons })).toThrow(/no lesson.*Leave id out/i);
  });
});

describe('talks', () => {
  const long = Array.from({ length: 50 }, (_, i) => said(i % 2 ? 'coach' : 'owner', `line ${i}`));
  const talks = [
    talk('t-new', NOW - HOUR, [said('owner', 'What do I train today?')], { summary: 'You picked forks for this week.' }),
    talk('t-old', NOW - 9 * DAY, long, { mode: 'review', gameId: 'g2' }),
    talk('t-lesson', NOW - DAY, long, { mode: 'lesson' }),
  ];

  it('every talk in one row, the newest first; the one that goes on and those inside a lesson are not among them', () => {
    const r = ask({ what: 'talks' }, { talks: [...talks, talk('t-open', NOW, [said('owner', 'Hi')])], openTalkId: 't-open' });
    expect(r.talks).toEqual([
      { talk_id: 't-new', when: '2026-12-23', kind: 'a talk', summary: 'You picked forks for this week.', lines: 1 },
      { talk_id: 't-old', when: '2026-12-14', kind: 'a talk about a game', game_id: 'g2', began_with: 'line 0', lines: 50 },
    ]);
    expect(ask({ what: 'talks', to: '2026-12-15' }, { talks }).talks).toHaveLength(1);
  });

  it('a talk he did not answer begins with the coach; a long summary is short in the list and whole in the talk', () => {
    const summary = 'You looked at your rook endings. '.repeat(20).trim();
    const two = [talk('t-1', NOW - HOUR, [said('app', 'Moment 1 of 1.'), said('coach', 'Your rook went to c1.')]), talk('t-2', NOW - DAY, [said('owner', 'Hi')], { summary })];
    const r = ask({ what: 'talks' }, { talks: two });
    expect(r.talks[0]).toMatchObject({ talk_id: 't-1', you_began_with: 'Your rook went to c1.' });
    expect(r.talks[1].summary.length).toBeLessThanOrEqual(280);
    expect(ask({ what: 'talks', id: 't-2' }, { talks: two }).summary).toBe(summary);
  });

  it('one of them with its last lines, and how many came before', () => {
    const r = ask({ what: 'talks', id: 't-old' }, { talks });
    expect(r.said).toHaveLength(30);
    expect(r.said.at(-1)).toEqual({ who: 'you', said: 'line 49' });
    expect(r.earlier_lines_left_out).toBe(20);
  });

  it('a long line is cut at the end of a sentence, and a board that was shown comes with its position', () => {
    const t = talk('t-b', NOW - HOUR, [
      said('coach', 'Here it turned', { position: { type: 'position', fen: '4k3/8/8/8/8/8/8/3RK3 w - - 0 1', color: 'black', title: 'Here it turned' } }),
      said('coach', 'Your rook stood alone. '.repeat(30)),
    ]);
    const r = ask({ what: 'talks', id: 't-b' }, { talks: [t] });
    expect(r.said[0]).toEqual({ who: 'you', showed: 'Here it turned', fen: '4k3/8/8/8/8/8/8/3RK3 w - - 0 1', his_color: 'black' });
    expect(r.said[1].said.length).toBeLessThanOrEqual(280);
    expect(r.said[1].said.endsWith('alone.')).toBe(true);
  });
});

describe('openings', () => {
  const caro = openingById('caro-kann')!;
  const progress = {
    [caro.lines[0].id]: { id: caro.lines[0].id, attempts: 3, cleanRuns: 3, slips: 1, learnedAt: NOW - DAY, lastAt: NOW - DAY, dueAt: new Date(2026, 11, 29).getTime(), fresh: 0 },
    [caro.lines[1].id]: { id: caro.lines[1].id, attempts: 1, cleanRuns: 1, slips: 0, lastAt: NOW - HOUR },
    [`trap-${caro.traps![0].id}`]: { id: `trap-${caro.traps![0].id}`, attempts: 1, cleanRuns: 1, slips: 0, lastAt: NOW - 2 * DAY },
  };

  it('every line and trap he began, the latest first, with its moves and how far he is', () => {
    const r = ask({ what: 'openings' }, { progress });
    expect(r.lines.map((l: any) => [l.opening, l.when, l.state])).toEqual([
      ['Caro-Kann', '2026-12-23', '1 of 3 clean runs'], ['Caro-Kann', '2026-12-22', 'Learned, back in 6 days'], ['Caro-Kann', '2026-12-21', '1 of 3 clean runs'],
    ]);
    expect(r.lines[0]).toMatchObject({ he_plays: 'black', moves: caro.lines[1].moves.map((m) => m.san), runs: 1, slips: 0 });
    expect(r.lines[2]).toMatchObject({ trap: caro.traps![0].title });
    expect(r.openings).toContain(`Caro-Kann with Black: 1 of ${caro.lines.length} lines learned, 1 line to practise.`);
  });

  it('only those of a span', () => {
    expect(ask({ what: 'openings', to: '2026-12-21' }, { progress }).lines).toHaveLength(1);
  });

  it('a line has the name the book gives it, as on the page', () => {
    const fens = playOut(caro.lines[1].moves.map((m) => m.san)).map((s) => s.fen);
    const book: Book = { names: [['B12', 'Caro-Kann Defense: Made-up Variation']], positions: Object.fromEntries(fens.slice(0, 5).map((f, i) => [fingerprint(positionKey(f)), i === 4 ? 0 : -1])) };
    expect(ask({ what: 'openings' }, { progress, book }).lines[0].name).toBe('Caro-Kann Defense: Made-up Variation');
    expect(ask({ what: 'openings' }, { progress }).lines[0]).not.toHaveProperty('name');
  });
});

describe('the tool', () => {
  let dir = '';
  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'coach-history-'));
    setDataDir(dir);
    for (const g of games) await save('games', g);
    await save('coach_sessions', talk('t-saved-1', Date.now() - DAY, [said('owner', 'Is knight takes e5 bad?'), said('coach', 'Yes: after knight takes e5 their queen comes to g5.')]));
  });
  afterAll(() => {
    setDataDir(null);
    rmSync(dir, { recursive: true, force: true });
  });
  const call = async (id: string, input: unknown) => {
    const s = newSession(id, undefined, 'test');
    const out = await runTool({ s, engine: { analyse: async () => [], close: () => {} }, emit: () => {} }, 'get_history', input);
    return { s, out: JSON.parse(out.content) };
  };

  it('the list on the Coach page knows a talk by what he said, and by the coach only where he said nothing', async () => {
    const opening = said('coach', "Play your game. I'll stay quiet until you give me a reason.");
    await save('coach_sessions', talk('t-game', Date.now(), [opening, said('owner', 'What is he doing with that move?'), said('coach', 'Threat?')]));
    await save('coach_sessions', talk('t-silent', Date.now(), [opening]));
    const rows = new Map((await sessionRows()).map((r) => [r.id, r.firstLine]));
    expect([rows.get('t-game'), rows.get('t-silent')]).toEqual(['You: What is he doing with that move?', opening.text]);
  });

  it('reads what is saved, and what was said then may be said again', async () => {
    const { s, out } = await call('history-1', { what: 'talks', id: 't-saved-1' });
    expect(out.said).toHaveLength(2);
    expect(s.allowedSans).toEqual(expect.arrayContaining(['Nxe5', 'Qg5']));
  });

  it('refuses what it does not know', async () => {
    expect((await call('history-2', { what: 'ratings' })).out.refused).toMatch(/what must be one of training, lessons, talks, openings/);
    expect((await call('history-3', {})).out.refused).toMatch(/what must be one of/);
    expect((await call('history-4', { what: 'talks', from: 'last week' })).out.refused).toMatch(/from must be a day/);
  });
});
