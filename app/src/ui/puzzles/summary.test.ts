import { describe, expect, it } from 'vitest';
import type { ItemResult, SafeRound, Summary, TrainerItem } from '../../trainer/types';
import { pictureOf } from '../../core';
import { act, begin, resultOf, type Act, type Taken } from './play';
import { againWords, backWords, dayWords, howItWent, levelChange, noteOf, partOf, statsOf, timeWords, type Finished } from './summary';

const NOW = new Date(2026, 11, 22, 23, 50).getTime();
const TOMORROW = new Date(2026, 11, 23, 0, 0).getTime();
const NOTHING = { mistakes: 0, mistakesWaiting: 0, safe: 0, safeWaiting: 0, look: false, puzzles: 0 };
const level = (rating: number, n = 40) => ({ rating, sd: 61, n });

const FREE = '4r2k/6pp/8/8/8/8/6PP/4Q2K w - - 0 1';
const puzzle = (source: 'own' | 'lichess'): TrainerItem => ({
  kind: 'puzzle', id: `${source}:1`, why: 'level',
  puzzle: { id: `${source}:1`, source, fen: FREE, solution: ['e1e8'], accepted: ['e1e8'], rating: 700, themes: ['mate1'] },
});
const round: SafeRound = {
  id: 'safe:g:9', gameId: 'g', ply: 9, fen: '3r3k/8/8/8/8/1N6/6PP/7K w - - 0 1', uci: 'b3d4', san: 'Nd4', safe: false, mine: true,
  replies: ['d8d4'], line: ['d8d4'], cost: 40,
};
const safe = (over: Partial<SafeRound> = {}): TrainerItem => ({ kind: 'safe', id: 'safe:g:9', why: 'level', round: { ...round, ...over } });
const look: TrainerItem = {
  kind: 'look', id: 'look:g:20', why: 'level', looks: ['attacks'], level: 1,
  stretch: { id: 'g:20', gameId: 'g', viewer: 'white', playedAt: 0, endsAtMistake: false, review: false, moves: [{ ply: 20, picture: pictureOf('4kb2/8/8/8/3N4/8/8/7K b - - 0 1', 'f8c5')!, isPlayer: false, loss: 0, looks: ['attacks'] }] },
};
/** An item with his answer already in (the board does not matter here). */
const took = (item: TrainerItem, result: Partial<ItemResult> = {}): Taken => ({ item, at: NOW, play: begin(item, 0), result: { ok: true, ms: 8000, ...result } });
const summary = (over: Partial<Summary> = {}): Summary => ({ right: 1, total: 2, before: level(1238), after: level(1252), back: 1, nextAt: TOMORROW, ...over });
const finished = (mode: Finished['choice']['mode'], done: Taken[], over: Partial<Finished> = {}): Finished => {
  // as the trainer counts it: a look never comes back, there is a new one in every game
  const back = done.filter((d) => d.item.kind !== 'look' && !d.result.ok).length;
  return { choice: { mode, aims: [], clock: 'clock5' }, done, ended: 'all', summary: summary({ right: done.filter((d) => d.result.ok).length, total: done.length, back, ...(back ? {} : { nextAt: undefined }) }), ...over };
};

describe('small words', () => {
  it('his time on an item', () => {
    expect([400, 8200, 59_600, 72_000, 120_000].map(timeWords)).toEqual(['1 s', '8 s', '1 min', '1 min 12 s', '2 min']);
  });
  it('counts days as he does: tomorrow begins at midnight', () => {
    expect(dayWords(new Date(2026, 11, 22, 23, 55).getTime(), NOW)).toBe('today');
    expect(dayWords(new Date(2026, 11, 23, 0, 10).getTime(), NOW)).toBe('tomorrow');
    expect(dayWords(new Date(2026, 11, 25, 9, 0).getTime(), NOW)).toBe('in 3 days');
    expect(dayWords(NOW - 5, NOW)).toBe('today');
  });
  it('what comes back, right for one and for many', () => {
    expect(backWords(0, undefined, NOW)).toBe('');
    expect(backWords(1, TOMORROW, NOW)).toBe('tomorrow');
    expect(backWords(4, TOMORROW, NOW)).toBe('the first tomorrow');
    expect(backWords(4, undefined, NOW)).toBe('');
  });
  it('his level, and what it was before', () => {
    expect(levelChange(level(1238), level(1252))).toEqual({ value: '1,250', hint: 'it was 1,240, give or take 60' });
    expect(levelChange(level(1238), level(1241))).toEqual({ value: '1,240', hint: 'as before, give or take 60' });
    expect(levelChange(level(1100, 5), level(1120, 15))).toEqual({ value: '–', hint: '5 more answers and it shows here' });
    expect(levelChange(level(1100, 5), level(1120, 19)).hint).toBe('1 more answer and it shows here');
    // the first time it shows there is nothing to compare it with
    expect(levelChange(level(1100, 10), level(1120, 30))).toEqual({ value: '1,120', hint: 'give or take 60' });
  });
  it('a note beside an item: only when his answer needs one', () => {
    expect(noteOf(took(puzzle('lichess')))).toBe('');
    expect(noteOf(took(puzzle('lichess'), { ok: false, hint: true }))).toBe('with a hint');
    const shown = act(begin(puzzle('lichess'), 0), { type: 'show' }, 900);
    expect(noteOf({ item: puzzle('lichess'), at: NOW, play: shown, result: resultOf(shown)! })).toBe('you asked for the answer');
    expect(noteOf(took(safe(), { said: false, sawWhy: false }))).toBe('their answer not found');
    expect(noteOf(took(safe(), { said: false, sawWhy: true }))).toBe('');
  });
});

describe('the numbers at the end', () => {
  const values = (f: Finished) => statsOf(f, NOW).map((s) => `${s.label}: ${s.value}${s.hint ? ` (${s.hint})` : ''}`);
  it('today: right, his level, and what comes back', () => {
    expect(values(finished('today', [took(puzzle('lichess')), took(safe(), { ok: false })]))).toEqual([
      'Right: 1 of 2', 'Your level: 1,250 (it was 1,240, give or take 60)', 'Comes back: 1 (tomorrow)',
    ]);
  });
  it('his level is left out where nothing could move it: his own positions have no known difficulty', () => {
    expect(values(finished('mistakes', [took(puzzle('own'))]))).toEqual(['Right: 1 of 1']); // nothing comes back, and "1 of 1" says it
  });
  it('safe or not: whether he sees the moves that lose something', () => {
    const f = finished('safe', [took(safe(), { said: false, sawWhy: true }), took(safe(), { ok: false, said: true }), took(safe({ safe: true }), { said: true })]);
    expect(values(f)).toEqual(['Right: 2 of 3', 'Danger seen: 1 of 2 (moves that were not safe)', 'Comes back: 1 (tomorrow)']);
  });
  it('board vision: how many of the pieces he saw, and his level there', () => {
    const seen = (...taps: string[]): Taken => {
      const play = [{ type: 'tick' }, ...taps.map((square) => ({ type: 'tap', square })), { type: 'check' }].reduce((p, a) => act(p, a as Act, 0), begin(look, 0));
      return { item: look, at: NOW, play, result: resultOf(play)! };
    };
    expect(values(finished('look', [seen('d4'), seen()]))).toEqual(['Right: 1 of 2', 'Pieces found: 1 of 2']);
    expect(statsOf(finished('look', [seen('d4', 'h1')]), NOW, { level: 2, name: 'Danger' })).toEqual([
      { label: 'Right', value: '0 of 1' }, { label: 'Pieces found', value: '1 of 1', hint: '1 tapped by mistake' },
      { label: 'Board vision level', value: '2 of 5', hint: 'Danger' },
    ]);
  });
  it('a rush: solved, the best before it, and how hard the puzzles got', () => {
    const run = { id: 'r', at: 0, mode: 'clock5' as const, focus: [], score: 1, strikes: 1, ms: 220_000, items: [] };
    const f = finished('rush', [took(puzzle('lichess')), took(puzzle('lichess'), { ok: false })], { ended: 'strikes' });
    expect(values({ ...f, rush: { run, best: 14 } })[0]).toBe('Solved: 1 (your best is 14)');
    expect(values({ ...f, rush: { run: { ...run, score: 15 }, best: 14 } })[0]).toBe('Solved: 15 (a new best, it was 14)');
    expect(values({ ...f, rush: { run: { ...run, score: 14 }, best: 14 } })[0]).toBe('Solved: 14 (as good as your best)');
    expect(values({ ...f, rush: { run, best: 0 } })[0]).toBe('Solved: 1');
    // the run as it was saved knows the difficulty it began at
    expect(values({ ...f, rush: { run: { ...run, start: 850 }, best: 0 } }).slice(0, 3)).toEqual([
      'Solved: 1', 'You got to: 890 (how hard the puzzles were)', 'Your level: 1,250 (it was 1,240, give or take 60)',
    ]);
  });
});

describe('how a session ended', () => {
  const run = { id: 'r', at: 0, mode: 'clock5' as const, focus: [], score: 1, strikes: 3, ms: 220_000, items: [] };
  const rush = (ended: Finished['ended']) => howItWent(finished('rush', [took(puzzle('lichess'))], { ended, rush: { run, best: 0 } }));
  it('a rush', () => {
    expect([rush('strikes'), rush('time'), rush('stopped'), rush('all')]).toEqual([
      '5 minutes. Three wrong answers after 3 min 40 s.', '5 minutes. The time is over.', '5 minutes. You stopped it after 3 min 40 s.', '5 minutes. No puzzles left.',
    ]);
  });
  it('ten items on his weak spots name them; the others say nothing', () => {
    const f = finished('aim', [took(puzzle('lichess'))]);
    expect(howItWent({ ...f, choice: { ...f.choice, aims: ['safe.into_take', 'chance.fork'] } })).toMatch(/^Moving a piece where it gets taken · /);
    expect(howItWent(finished('today', [took(puzzle('lichess'))]))).toBe('');
  });
});

it('the kind of a question in a mixed round has the name it has on the Train page', () => {
  expect(partOf(puzzle('own'))).toBe('mistakes');
  expect(partOf(puzzle('lichess'))).toBe('puzzles');
  for (const kind of ['safe', 'look'] as const) expect(partOf({ kind } as TrainerItem)).toBe(kind);
});

describe('the one thing to do next', () => {
  const ready = { ...NOTHING, mistakes: 4, look: true, puzzles: 9000 };
  it('the same again while there is something, else back to the page', () => {
    expect(againWords('rush', ready)).toBe('Go again');
    expect(againWords('aim', ready)).toBe('Ten more');
    expect(againWords('mistakes', ready)).toBe('4 more');
    expect(againWords('mistakes', { ...ready, mistakes: 40 })).toBe('Ten more');
    expect(againWords('puzzles', ready)).toBe('Ten more');
    expect(againWords('safe', ready)).toBeNull();
    expect(againWords('look', ready)).toBe('Six more moves');
  });
});
