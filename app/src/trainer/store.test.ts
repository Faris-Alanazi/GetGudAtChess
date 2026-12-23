import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SafeCheck } from './safe';
import type { TrainerAnswer, TrainerCard } from './types';

const saved: Record<string, { id: string }[]> = {};
const put = vi.fn(async (_c: string, _v: { id: string }) => {});
const remove = vi.fn(async (_c: string, _id: string) => {});
const getAll = vi.fn(async (c: string) => saved[c] ?? []);
vi.mock('../store/db', () => ({ db: { getAll: (c: string) => getAll(c), put: (c: string, v: { id: string }) => put(c, v), remove: (c: string, id: string) => remove(c, id) } }));

const answer = (id: string, at: number, p: Partial<TrainerAnswer> = {}): TrainerAnswer => ({ id, at, mode: 'today', kind: 'puzzle', itemId: 'li:a', ok: true, ms: 1, ...p });
const card: TrainerCard = { id: 'li:a', kind: 'puzzle', box: 1, dueAt: 0, attempts: 1, correct: 0, lastAt: 0 };

async function fresh() {
  vi.resetModules();
  return (await import('./store')).useTrainerStore;
}
beforeEach(() => {
  for (const k of Object.keys(saved)) delete saved[k];
  for (const f of [put, remove, getAll]) f.mockClear();
  put.mockImplementation(async () => {});
  getAll.mockImplementation(async (c: string) => saved[c] ?? []);
});

describe('the saved answers, cards and doses', () => {
  it('are read once, the oldest answer first', async () => {
    saved.trainer_answers = [answer('b', 9), answer('a', 5)];
    saved.trainer_cards = [card];
    saved.trainer_sessions = [{ id: 'dose-1' }];
    const store = await fresh();
    await Promise.all([store.getState().load(), store.getState().load()]);
    expect(store.getState().answers.map((a) => a.id)).toEqual(['a', 'b']);
    expect(store.getState().cards['li:a']).toEqual(card);
    expect(store.getState().loaded).toBe(true);
    expect(getAll.mock.calls.filter(([c]) => c === 'trainer_answers')).toHaveLength(1);
  });
  it('an answer shows at once and is saved; a miss makes a card, and a learned card goes', async () => {
    const store = await fresh();
    await store.getState().load();
    void store.getState().saveAnswer(answer('x', 1), { id: 'li:a', kind: 'puzzle', clean: false });
    expect(store.getState().answers).toHaveLength(1);
    expect(store.getState().cards['li:a'].box).toBe(1);
    await store.getState().settled();
    expect(put.mock.calls.map(([c]) => c)).toEqual(['trainer_answers', 'trainer_cards']);
    store.setState({ cards: { 'li:a': { ...card, box: 5, dueAt: 0 } } });
    await store.getState().saveAnswer(answer('y', Date.now()), { id: 'li:a', kind: 'puzzle', clean: true });
    expect(store.getState().cards['li:a']).toBeUndefined();
    expect(remove).toHaveBeenCalledWith('trainer_cards', 'li:a');
  });
  it('a clean first answer makes no card', async () => {
    const store = await fresh();
    await store.getState().saveAnswer(answer('x', 1), { id: 'li:a', kind: 'puzzle', clean: true });
    expect(put.mock.calls.map(([c]) => c)).toEqual(['trainer_answers']);
    expect(remove).not.toHaveBeenCalled();
  });
  it('says when saving failed, and never throws', async () => {
    const store = await fresh();
    put.mockRejectedValue(new Error('disk full'));
    await store.getState().saveAnswer(answer('x', 1));
    expect(store.getState().error).toBe('disk full');
    put.mockImplementation(async () => {});
    await store.getState().saveAnswer(answer('y', 2));
    expect(store.getState().error).toBeUndefined();
  });
  it('waits for everything that is still being saved', async () => {
    const store = await fresh();
    let letGo = () => {};
    put.mockImplementationOnce(() => new Promise<void>((r) => { letGo = r; }));
    void store.getState().saveAnswer(answer('x', 1));
    let done = false;
    const waiting = store.getState().settled().then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    letGo();
    await waiting;
    expect(done).toBe(true);
  });
  it('keeps only the safe rounds the engine is certain of, checked with the rules of today', async () => {
    const { SAFE_VERSION } = await import('./safe');
    const round = { id: 'safe:g:1' };
    saved.safe_rounds = [
      { id: 'safe:g:1', version: SAFE_VERSION, checkedAt: 1, round } as unknown as SafeCheck,
      { id: 'safe:g:2', version: SAFE_VERSION, checkedAt: 1, why: 'unclear' } as unknown as SafeCheck,
      { id: 'safe:g:3', version: SAFE_VERSION - 1, checkedAt: 1, round: { id: 'safe:g:3' } } as unknown as SafeCheck,
    ];
    const store = await fresh();
    await store.getState().loadRounds();
    expect(store.getState().rounds).toEqual([round]);
  });
  it('how a game on "Win it" ended: the same try is written again, and what the engine checked is read', async () => {
    saved.win_checks = [{ id: 'g1' }];
    saved.win_results = [{ id: 'game:g1:5' }];
    const store = await fresh();
    await store.getState().load();
    expect(store.getState().winChecks).toEqual([{ id: 'g1' }]);
    const r = { id: 'game:g2:9', task: 'game:g2', at: 9, won: false, how: 'gone', moves: 4, takebacks: 0 } as const;
    await store.getState().saveWin(r);
    await store.getState().saveWin({ ...r, won: true, how: 'mate', moves: 12, takebacks: 1 });
    expect(store.getState().wins.map((w) => [w.id, w.won])).toEqual([['game:g1:5', undefined], ['game:g2:9', true]]);
    expect(put.mock.calls.map(([c]) => c)).toEqual(['win_results', 'win_results']);
  });
  it('"Delete everything" empties it, and a load that began before cannot bring it back', async () => {
    const store = await fresh();
    let give: (v: { id: string }[]) => void = () => {};
    getAll.mockImplementation((c: string) => (c === 'trainer_answers' ? new Promise((r) => { give = r; }) : Promise.resolve([])));
    const loading = store.getState().load();
    store.getState().forget();
    give([answer('a', 5)]);
    await loading;
    expect(store.getState()).toMatchObject({ answers: [], cards: {}, doses: [], rounds: [], wins: [], winChecks: [] });
  });
  it('and empties the minutes of his days with it', async () => {
    const store = await fresh();
    const { useDays } = await import('./days');
    await useDays.getState().load();
    useDays.getState().add('mix', 1000);
    expect(Object.keys(useDays.getState().days)).toHaveLength(1);
    store.getState().forget();
    expect(useDays.getState().days).toEqual({});
  });
});
