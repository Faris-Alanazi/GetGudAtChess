import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { EVENTS_VERSION } from '../../core/events';
import { game, moment, SLIPS, type Slip } from './fixture';
import { foundOver, habitFacts, oneMoreLike, spotCounts, thinkingOver } from './habits';
import { recordOf, seenBefore, type LessonRecord } from './store';
import { begin, step, type LessonWords } from './lesson';
import { noMemory, talker } from './talk';

/** A few counted games of his, newest last, each with these slips. */
function shelf(all: Slip[][]): { games: GameRecord[]; analyses: Record<string, GameAnalysis> } {
  const games: GameRecord[] = [];
  const analyses: Record<string, GameAnalysis> = {};
  all.forEach((slips, k) => {
    const id = `g${k}`;
    const { g, a } = game(slips, { id, playedAt: k + 1, speed: 'rapid', plyCount: 60, rated: true } as Partial<GameRecord>, { eventsVersion: EVENTS_VERSION });
    games.push(g);
    analyses[id] = { ...a, id, gameId: id, ledger: a.ledger.map((e) => ({ ...e, gameId: id, id: `${id}:${e.ply}`, playedAt: k + 1 })) };
  });
  return { games, analyses };
}

describe('how often a kind of mistake comes up', () => {
  const { games, analyses } = shelf([[SLIPS.intoTake], [SLIPS.intoTake, { ...SLIPS.freePiece, ply: 51 }], [SLIPS.intoTake], [SLIPS.quiet]]);
  const c = spotCounts(games, analyses);
  it('counts his latest games and names the costliest kind', () => {
    expect(c).toMatchObject({ games: 4, first: 'safe.into_take', top: ['safe.into_take', 'chance.free_piece'] });
    expect(c.n['safe.into_take']).toBe(3);
    expect(habitFacts({ spot: 'safe.into_take' }, 0, c)).toMatchObject({ n: 3, games: 4, first: true, again: 0 });
    expect(habitFacts({ spot: 'chance.free_piece' }, 1, c)).toMatchObject({ n: 1, first: false, again: 1 });
    expect(habitFacts({ spot: 'safe.fork' }, 0, c)).toMatchObject({ n: 0, first: false });
  });
  it('says nothing about a mistake without a kind, or without games', () => {
    expect(habitFacts({}, 0, c)).toBeNull();
    // a catch-all kind is no habit
    expect(habitFacts({ spot: 'safe.later' }, 1, c)).toBeNull();
    expect(habitFacts({ spot: 'better.opening' }, 0, c)).toBeNull();
    expect(habitFacts({ spot: 'safe.fork' }, 0, spotCounts([], {}))).toBeNull();
  });
});

describe('one more like it', () => {
  const { games, analyses } = shelf([[{ ...SLIPS.intoTake, before: 60, after: 40 }], [{ ...SLIPS.intoTake, before: 70, after: 20 }], [SLIPS.freePiece]]);
  const here = { ...moment(SLIPS.intoTake), gameId: 'other' };
  it('the clearest position of another game with the same mistake', () => {
    expect(oneMoreLike(here, games, analyses, new Set())).toMatchObject({ gameId: 'g1', spot: 'safe.into_take', ask: 'reply', decided: false });
  });
  it('never one he has seen, never one from this game', () => {
    expect(oneMoreLike(here, games, analyses, new Set(['g1:41']))).toMatchObject({ gameId: 'g0' });
    expect(oneMoreLike({ ...here, gameId: 'g1' }, games, analyses, new Set())).toMatchObject({ gameId: 'g0' });
    expect(oneMoreLike(here, games, analyses, new Set(['g0:41', 'g1:41']))).toBeNull();
  });
  it('none for a mistake that was not asked', () => {
    expect(oneMoreLike({ ...here, ask: null }, games, analyses, new Set())).toBeNull();
  });
});

const w: LessonWords = { talk: talker('straight', noMemory()), story: 'blow', good: null, habit: () => null };
const rec = (runs: Partial<LessonRecord['runs'][0]>[], id = 'g'): LessonRecord => ({ id, gameId: id, at: 1, style: 'straight', done: true, runs: runs.map((r) => ({ ply: 1, kind: 'unsafe', tries: 0, hint: false, ...r })) });

describe('what is kept of a lesson', () => {
  it('the moments he worked on, not the extra ones and not the ones still to come', () => {
    let l = begin([moment(SLIPS.intoTake), moment({ ...SLIPS.freePiece, ply: 51 })], w);
    expect(recordOf(l, 'g', 'straight', 5)).toMatchObject({ id: 'g', done: false, runs: [] });
    for (const e of [{ type: 'start' }, { type: 'mind', mind: 'safe' }, { type: 'showMe', answer: null }] as const) l = step(l, e, w);
    expect(recordOf(l, 'g', 'roast', 5)).toEqual({
      id: 'g', gameId: 'g', at: 5, style: 'roast', done: false,
      runs: [{ ply: 41, kind: 'unsafe', spot: 'safe.into_take', mind: 'safe', thinking: 'not_checked', found: 'shown', tries: 0, hint: false }],
    });
  });
  it('"one more like it" is kept only as a position he has seen, also when the lesson is done again', () => {
    const extra = { ...moment({ ...SLIPS.intoTake, ply: 61 }), gameId: 'other' };
    let l = begin([moment(SLIPS.intoTake)], w);
    for (const e of [{ type: 'start' }, { type: 'mind', mind: 'safe' }, { type: 'showMe', answer: null }, { type: 'more', moment: extra }] as const) l = step(l, e, w);
    const first = recordOf(l, 'g', 'straight', 5);
    expect(first).toMatchObject({ runs: [{ ply: 41 }], more: ['other:61'] });
    expect(recordOf(begin([], w), 'g', 'straight', 6, first)).toMatchObject({ runs: [], more: ['other:61'] });
    expect([...seenBefore([first, rec([{ ply: 7 }], 'h')])]).toEqual(['g:41', 'other:61', 'h:7']);
  });
  it('how he was thinking and what he found, over all lessons', () => {
    const all = [rec([{ thinking: 'not_checked', found: 'first' }, { thinking: 'rushed', found: 'shown' }]), rec([{ thinking: 'not_checked', found: 'later' }, {}], 'h')];
    expect(thinkingOver(all)).toEqual([{ kind: 'not_checked', n: 2, of: 3 }, { kind: 'rushed', n: 1, of: 3 }]);
    expect(foundOver(all)).toEqual({ found: 2, asked: 3 });
    expect(thinkingOver([])).toEqual([]);
  });
});

describe('the saved lessons', () => {
  const put = vi.fn(async () => {});
  const getAll = vi.fn(async (): Promise<unknown[]> => []);
  async function fresh() {
    vi.resetModules();
    vi.doMock('../../store/db', () => ({ db: { put, getAll } }));
    return (await import('./store')).useLessons;
  }
  beforeEach(() => { put.mockClear(); getAll.mockClear(); getAll.mockResolvedValue([]); });
  it('are read once; one game has one record, the newest', async () => {
    getAll.mockResolvedValue([rec([], 'a'), rec([], 'b')]);
    const s = await fresh();
    await Promise.all([s.getState().load(), s.getState().load()]);
    expect(getAll).toHaveBeenCalledTimes(1);
    await s.getState().save({ ...rec([], 'a'), at: 9 });
    expect(s.getState().lessons.map((x) => `${x.id}${x.at}`)).toEqual(['b1', 'a9']);
    expect(put).toHaveBeenCalledWith('coach_lessons', expect.objectContaining({ id: 'a', at: 9 }));
  });
  it('"Delete everything" leaves nothing in memory, also from a load on its way', async () => {
    let done: (x: unknown[]) => void = () => {};
    getAll.mockReturnValue(new Promise<unknown[]>((r) => { done = r; }));
    const s = await fresh();
    const p = s.getState().load();
    s.getState().forget();
    done([rec([], 'a')]);
    await p;
    expect(s.getState().lessons).toEqual([]);
  });
  it('a save that fails is told, not thrown', async () => {
    put.mockRejectedValueOnce(new Error('disk full'));
    const s = await fresh();
    await s.getState().save(rec([], 'a'));
    expect(s.getState().error).toBe('disk full');
    expect(s.getState().lessons).toHaveLength(1);
  });
});
