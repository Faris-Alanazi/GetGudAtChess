import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainDay } from './day';

let saved: TrainDay[] = [];
const put = vi.fn(async (_c: string, _v: TrainDay & { rev?: number }, _o?: { keepalive?: boolean }) => {});
const getAll = vi.fn(async (_c: string) => saved);
vi.mock('../store/db', () => ({ db: { getAll: (c: string) => getAll(c), put: (c: string, v: TrainDay, o?: { keepalive?: boolean }) => put(c, v, o) } }));

const NOW = new Date(2026, 11, 23, 14).getTime();
const TODAY = '2026-12-23';
const today = (p: Partial<TrainDay> = {}): TrainDay => ({ id: TODAY, ms: 0, parts: {}, done: [], ...p });

async function fresh() {
  vi.resetModules();
  return (await import('./days')).useDays;
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  saved = [];
  put.mockClear();
  put.mockImplementation(async () => {});
  getAll.mockClear();
  getAll.mockImplementation(async () => saved);
});
afterEach(() => { vi.useRealTimers(); });

describe('the minutes of the days', () => {
  it('are read once', async () => {
    saved = [today({ ms: 5, parts: { mix: 5 } })];
    const days = await fresh();
    await Promise.all([days.getState().load(), days.getState().load()]);
    expect(days.getState().days[TODAY]).toEqual(saved[0]);
    expect(getAll).toHaveBeenCalledTimes(1);
  });
  it('time shows at once and is saved every quarter of a minute', async () => {
    const days = await fresh();
    await days.getState().load();
    days.getState().add('mix', 5000);
    days.getState().add('mix', 5000);
    expect(days.getState().days[TODAY].parts.mix).toBe(10_000);
    expect(put).not.toHaveBeenCalled();
    days.getState().add('mix', 5000);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0].slice(0, 2)).toEqual(['train_days', { ...today({ ms: 15_000, parts: { mix: 15_000 }, lastAt: NOW }), rev: 15_000 }]);
  });
  it('is saved when he leaves, also in a page that closes; not when there is nothing new', async () => {
    const days = await fresh();
    await days.getState().load();
    days.getState().save(true);
    expect(put).not.toHaveBeenCalled();
    days.getState().add('win', 3000);
    days.getState().save(true);
    days.getState().save(true);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0][2]).toEqual({ keepalive: true });
  });
  it('time counted before the saved copy is read is added to it, and nothing is saved over it', async () => {
    let answer: (v: TrainDay[]) => void = () => {};
    getAll.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const days = await fresh();
    const loading = days.getState().load();
    days.getState().add('mix', 20_000);
    days.getState().finish('coach');
    days.getState().save(true);
    expect(put).not.toHaveBeenCalled();
    expect(days.getState().days[TODAY].ms).toBe(20_000);
    answer([today({ ms: 60_000, parts: { coach: 60_000 } })]);
    await loading;
    expect(days.getState().days[TODAY]).toEqual(today({ ms: 80_000, parts: { coach: 60_000, mix: 20_000 }, done: ['coach'], lastAt: NOW }));
    expect(put.mock.calls.at(-1)![1]).toMatchObject({ ms: 80_000, done: ['coach'] });
  });
  it('a part that is over is saved at once', async () => {
    const days = await fresh();
    await days.getState().load();
    days.getState().finish('openings');
    expect(put.mock.calls[0][1]).toMatchObject({ done: ['openings'] });
    days.getState().finish('openings');
    expect(put).toHaveBeenCalledTimes(1);
  });
  it('a save that failed says so and is tried again', async () => {
    const days = await fresh();
    await days.getState().load();
    put.mockRejectedValueOnce(new Error('disk full'));
    days.getState().finish('win');
    await vi.waitFor(() => expect(days.getState().error).toBe('disk full'));
    days.getState().save();
    await vi.waitFor(() => expect(days.getState().error).toBeUndefined());
    expect(put).toHaveBeenCalledTimes(2);
  });
  it('another window went on: its minutes are taken over', async () => {
    const days = await fresh();
    await days.getState().load();
    days.getState().add('mix', 1000);
    saved = [today({ ms: 65_000, parts: { mix: 60_000, win: 5000 }, done: ['win'] })];
    await days.getState().refresh();
    expect(days.getState().days[TODAY]).toEqual({ ...saved[0], lastAt: NOW });
  });
  const clock = (h: number, m: number) => vi.setSystemTime(new Date(2026, 11, 24, h, m).getTime());
  it('a new day begins at six in the morning, but not in the middle of a training', async () => {
    const days = await fresh();
    await days.getState().load();
    clock(5, 59);
    days.getState().add('mix', 1000);
    clock(6, 1);
    days.getState().add('mix', 2000);
    days.getState().finish('mix');
    expect(days.getState().days).toMatchObject({ [TODAY]: { ms: 3000, done: ['mix'] } });
    clock(9, 0);
    days.getState().add('coach', 500);
    expect(days.getState().days).toMatchObject({ [TODAY]: { ms: 3000 }, '2026-12-24': { ms: 500 } });
    days.getState().save();
    expect(put.mock.calls.map((c) => c[1].id)).toEqual([TODAY, '2026-12-24']);
  });
  it('the page opened anew in the middle of such a training goes on with its day', async () => {
    saved = [today({ ms: 60_000, parts: { mix: 60_000 }, lastAt: new Date(2026, 11, 24, 5, 58).getTime() })];
    const days = await fresh();
    clock(6, 5);
    const loading = days.getState().load();
    days.getState().add('mix', 5000);
    await loading;
    expect(days.getState().days).toEqual({ [TODAY]: today({ ms: 65_000, parts: { mix: 65_000 }, lastAt: Date.now() }) });
  });
  it('"Delete everything" empties it, also while it is still being read', async () => {
    let answer: (v: TrainDay[]) => void = () => {};
    getAll.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const days = await fresh();
    const loading = days.getState().load();
    days.getState().add('mix', 20_000);
    days.getState().forget();
    answer([today({ ms: 60_000 })]);
    await loading;
    expect(days.getState().days).toEqual({});
    days.getState().save();
    expect(put).not.toHaveBeenCalled();
  });
});
