// The Train page in the player file: today's 30 minutes, and how each training goes. Made-up players only.
import { describe, expect, it } from 'vitest';
import type { Drill, DrillCheck, VisionAttempt } from '../../../src/contracts/types';
import { DRILL_CHECK } from '../../../src/contracts/config';
import { levelWords, ratingText } from '../../../src/ui/puzzles/pageWords';
import { MODE_TITLE } from '../../../src/ui/puzzles/words';
import { DAY_TITLE } from '../../../src/ui/train/day/words';
import { reachedRating } from '../../../src/rush/run';
import type { RushRun } from '../../../src/rush/types';
import type { TrainDay } from '../../../src/trainer/day';
import { levelOf, ratedAnswers } from '../../../src/trainer/level';
import type { TrainerAnswer } from '../../../src/trainer/types';
import { WIN_VERSION, type WinCheck, type WinResult } from '../../../src/trainer/winit';
import { madeUpPlayer } from '../madeUp';
import { dayPart, trainingPart, type TrainingSaved } from './training';

const MIN = 60_000, DAY = 86_400_000;
// a Wednesday evening
const NOW = new Date(2026, 11, 23, 18).getTime();
const NOTHING: TrainingSaved = {
  games: [], analyses: {}, book: null, now: NOW, days: [], doses: [], answers: [], runs: [], looks: [], drills: [], drillChecks: [], wins: [], winChecks: [], lessons: [], progress: {},
};
const saved = (over: Partial<TrainingSaved> = {}): TrainingSaved => ({ ...NOTHING, ...over });
const day = (id: string, minutes: number, over: Partial<TrainDay> = {}): TrainDay => ({ id, ms: minutes * MIN, parts: { mix: minutes * MIN }, done: [], ...over });
const text = (p: { title: string; lines: string[] }) => [p.title, ...p.lines].join('\n');

describe("today's 30 minutes", () => {
  it('what is done, what is next and what is left, with the names and the minutes of the card', () => {
    const today = day('2026-12-23', 12, { parts: { coach: 5 * MIN, mix: 7 * MIN }, done: ['coach'] });
    const p = dayPart(saved({ ...madeUpPlayer(NOW, 3), days: [today] }));
    expect(p.title).toBe(`${DAY_TITLE} (the training day of 23 Dec 2026)`);
    expect(p.lines[0]).toBe('12 of 30 minutes. With the coach, 5 minutes: done. Mixed questions, 17 minutes: next, begun. Openings, 5 minutes: later. Puzzle rush, 3 minutes: later.');
  });

  it('a day that is full says so', () => {
    const p = dayPart(saved({ days: [day('2026-12-23', 31, { fullAt: NOW - MIN, done: ['mix', 'rush', 'openings'], parts: { mix: 23 * MIN, openings: 5 * MIN, rush: 3 * MIN } })] }));
    expect(p.lines[0]).toMatch(/^31 minutes\. The day is done\. Mixed questions, 23 minutes: done\./);
  });

  it('after midnight it is still the day of the evening', () => {
    const late = new Date(2026, 11, 24, 1).getTime();
    expect(dayPart(saved({ now: late, days: [day('2026-12-23', 12)] })).title).toContain('23 Dec 2026');
  });

  it('the last seven days: which were done, and which were only begun', () => {
    const days = [day('2026-12-15', 30), day('2026-12-18', 30), day('2026-12-20', 12), day('2026-12-21', 33), day('2026-12-23', 4)];
    const p = dayPart(saved({ days, doses: [{ at: new Date(2026, 11, 17, 20).getTime() }] }));
    expect(p.lines[1]).toBe('Of the last 7 days (17 to 23 Dec 2026), 3 were done: Thursday, Friday and Monday. Begun, not done: Sunday, 12 of 30 minutes.');
  });

  it('says from when the days are counted when that was this week, and nothing of a week before the first one', () => {
    expect(dayPart(saved({ days: [day('2026-12-22', 30)] })).lines[1]).toBe('Of the last 7 days (17 to 23 Dec 2026), 1 was done: Tuesday. The app counts them since 22 Dec 2026.');
    expect(dayPart(saved()).lines).toHaveLength(1);
  });

  it('the lesson that waits, as the Coach page names it', () => {
    const p = dayPart(saved(madeUpPlayer(NOW, 3)));
    expect(p.lines.at(-1)).toBe('The lesson that waits for them: "Learn from your last loss". Rapid against opp-0, 23 Dec 2026 (game_id g0), 1 moment to look at.');
  });

  it('never "yesterday": a talk can go on for days with the same file', () => {
    expect(text(dayPart(saved({ ...madeUpPlayer(NOW, 3), days: [day('2026-12-22', 30)] })))).not.toMatch(/yesterday|tomorrow| today[^']/i);
  });
});

const answer = (i: number, over: Partial<TrainerAnswer>): TrainerAnswer => ({ id: `a${i}`, at: NOW - i * 60 * MIN, mode: 'today', kind: 'puzzle', itemId: `li:${i}`, ok: true, ms: 9000, ...over });
const rush = (i: number, score: number, over: Partial<RushRun> = {}): RushRun => ({ id: `r${i}`, at: NOW - i * DAY, mode: 'clock3', focus: [], score, strikes: 3, ms: 180_000, items: [], start: 800, ...over });

describe('what they train, and how it goes', () => {
  it('is not there before they trained anything', () => {
    expect(trainingPart(saved()).lines).toEqual([]);
  });

  it('the names of the trainings are the ones on the page', () => {
    const answers = [answer(1, { rating: 900 }), answer(2, { itemId: 'own:g1:7' }), answer(3, { kind: 'safe', itemId: 'safe:g1:7', safe: false, said: false })];
    const t = text(trainingPart(saved({ answers, runs: [rush(1, 9)], looks: [look(1)] })));
    for (const name of [MODE_TITLE.puzzles, MODE_TITLE.mistakes, MODE_TITLE.safe, MODE_TITLE.look, MODE_TITLE.rush]) expect(t, name).toContain(name);
  });

  it('the puzzle level as the page writes it, and how many answers are missing before it can be said', () => {
    const answers = Array.from({ length: 30 }, (_, i) => answer(i, { rating: 1200, ok: i % 3 !== 0 }));
    const l = levelWords(levelOf(ratedAnswers(answers, []), NOW));
    expect(trainingPart(saved({ answers })).lines).toContain(`Puzzle level: ${l.rating}, ${l.give} (from 30 puzzles).`);
    expect(trainingPart(saved({ answers: answers.slice(0, 8) })).lines).toContain('Puzzle level: 12 more puzzles and it can be said.');
  });

  it('how much was right in the last 30 days, each training for itself, and how often they saw the danger', () => {
    const answers = [
      ...Array.from({ length: 10 }, (_, i) => answer(i, { rating: 900, ok: i < 7 })),
      ...Array.from({ length: 8 }, (_, i) => answer(20 + i, { itemId: `safe:g${i}:7`, kind: 'safe', ok: i < 5, safe: i % 2 === 0, said: i === 1 })),
      ...Array.from({ length: 4 }, (_, i) => answer(40 + i, { itemId: `own:g${i}:7`, ok: i < 1 })),
      answer(99, { at: NOW - 40 * DAY, rating: 900 }),
    ];
    expect(trainingPart(saved({ answers })).lines).toContain(
      'Right in the last 30 days: Puzzles 7 of 10; My mistakes 1 of 4; Safe or not? 5 of 8, danger seen 3 of 4.',
    );
    // what he trained before single answers were kept is not "nothing"
    expect(trainingPart(saved({ answers: answers.slice(0, 10) })).lines).toContain('Right since 23 Dec 2026, when the app began to keep every answer: Puzzles 7 of 10.');
    // an hour after midnight still belongs to the training day before, here as in get_history
    const atNight = answer(0, { at: new Date(2026, 11, 23, 1).getTime() });
    expect(trainingPart(saved({ answers: [atNight] })).lines).toContain('Right since 22 Dec 2026, when the app began to keep every answer: Puzzles 1 of 1.');
  });

  it('Puzzle rush: the best on each clock and the last one; rushes from before the new rules do not count', () => {
    const runs = [rush(0, 9), rush(2, 17), rush(3, 22, { mode: 'clock5' }), rush(4, 60, { start: undefined })];
    const level = ratingText(reachedRating(runs[0])!);
    expect(trainingPart(saved({ runs })).lines).toContain(`Puzzle rush: best 22 in 5 minutes, 17 in 3 minutes. The last one, 23 Dec 2026: 9 solved in 3 minutes, up to puzzles of level ${level}.`);
    expect(trainingPart(saved({ runs: [rush(4, 60, { start: undefined })] })).lines).toEqual([]);
  });

  it('their own mistakes that can be practised now: new ones, and those whose day has come', () => {
    const drill = (i: number, over: Partial<Drill> = {}) => ({ id: `g${i}:7`, dueAt: 0, attempts: 0, ...over }) as Drill;
    const check = (i: number, clear = true) => ({ id: `g${i}:7`, version: DRILL_CHECK.version, clear, accepted: [], good: [] }) as unknown as DrillCheck;
    const drills = [drill(1), drill(2), drill(3, { attempts: 1, dueAt: NOW + 3 * DAY }), drill(4, { attempts: 2, dueAt: NOW - DAY }), drill(5, { attempts: 1, dueAt: NOW - DAY }), drill(6), drill(7, { retired: true })];
    // 6 is not clear, 7 no longer costs anything, 5 was asked an hour ago
    const d = saved({ drills, drillChecks: [1, 2, 3, 4, 5, 7].map((i) => check(i)).concat(check(6, false)), answers: [answer(1, { itemId: 'own:g5:7' })] });
    expect(trainingPart(d).lines).toContain('My mistakes: 3 positions from their own games are ready to practise.');
  });

  it('Win it: the won games that got away, how they went when played on, and the checkmates', () => {
    // winning until the last move, then lost
    const { games, analyses } = madeUpPlayer(NOW, 5, undefined, [52, 80, 90, 92], 20);
    const winChecks: WinCheck[] = games.map((g) => ({ id: g.id, version: WIN_VERSION, checkedAt: NOW, ply: 7, win: 92 }));
    const result = (task: string, won: boolean, over: Partial<WinResult> = {}): WinResult => ({ id: `${task}@1`, task, at: NOW - 60 * MIN, won, how: won ? 'mate' : 'gone', moves: 12, takebacks: 0, ...over });
    const d = saved({ games, analyses, winChecks });
    expect(trainingPart(d).lines).toContain('Win it: 5 won games of theirs that got away wait to be played on.');
    const played = saved({ ...d, wins: [result('game:g0', true), result('game:g1', false), result('mate:queen', true, { moves: 9 })] });
    expect(trainingPart(played).lines).toContain('Win it: 5 won games of theirs that got away. Played on: 1 won, 1 not won yet. Fewest moves for a checkmate with a queen: 9.');
  });

  it('Board vision: the level, the looks and what the next level needs', () => {
    const looks = Array.from({ length: 24 }, (_, i) => look(i));
    const l = trainingPart(saved({ looks })).lines.find((x) => x.startsWith('Board vision'));
    expect(l).toBe('Board vision: level 2 of 5 (Danger). Right: attacks 100%. For the next level: answer look 2 (danger) at least 20 times. Now 0.');
  });

  it('whether it works, in the one sentence of the Progress page, once a kind of mistake was trained', () => {
    const answers = Array.from({ length: 12 }, (_, i) => answer(i, { spot: 'safe.fork', kind: 'safe', itemId: `safe:g${i}:7`, safe: true, said: true }));
    expect(trainingPart(saved({ answers })).lines.at(-1)).toBe('Is their training working? Their page says: "Too early to say."');
    expect(text(trainingPart(saved({ answers: answers.slice(0, 5) })))).not.toContain('working?');
  });
});

function look(i: number): VisionAttempt {
  return { id: `g:${i}:attacks`, at: NOW - i * DAY / 4, look: 'attacks', gameId: 'g', ply: i + 1, fen: '', answer: 1, found: 1, missed: 0, wrong: 0, ms: 3000, level: 1, source: 'drill' };
}
