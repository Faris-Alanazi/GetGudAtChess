import { describe, expect, it, vi } from 'vitest';

const put = vi.fn(async () => {});
vi.mock('../store/db', () => ({
  db: {
    getAll: vi.fn(async (c: string) => (c === 'rush_runs' ? [{ id: 'old', at: 5 }, { id: 'new', at: 9 }] : [])),
    put: (...a: unknown[]) => put(...(a as [])),
  },
}));

import { useRush } from './store';
import type { RushRun } from './types';

describe('rush store', () => {
  it('loads the saved runs from rush_runs, newest first', async () => {
    await useRush.getState().load();
    expect(useRush.getState().loaded).toBe(true);
    expect(useRush.getState().runs.map((r) => r.id)).toEqual(['new', 'old']);
  });

  it('shows a finished run at once and saves it into rush_runs', async () => {
    await useRush.getState().load();
    await useRush.getState().save({ id: 'now', at: 20 } as RushRun);
    expect(useRush.getState().runs.map((r) => r.id)).toEqual(['now', 'new', 'old']);
    expect(put).toHaveBeenCalledWith('rush_runs', { id: 'now', at: 20 });
  });

  it('forget drops the runs held in memory (after "delete everything" in Settings)', async () => {
    await useRush.getState().load();
    useRush.getState().forget();
    expect(useRush.getState().runs).toEqual([]);
    expect(useRush.getState().loaded).toBe(true);
  });

  it('a load that was on its way when everything was deleted does not bring the runs back', async () => {
    // a fresh copy of the store, so the load above is not reused
    vi.resetModules();
    const { db } = await import('../store/db');
    const { useRush } = await import('./store');
    let answer: (runs: unknown) => void = () => {};
    vi.mocked(db.getAll).mockImplementationOnce(() => new Promise((r) => { answer = r; }) as never);
    const loading = useRush.getState().load();
    useRush.getState().forget();
    answer([{ id: 'gone', at: 1 }]);
    await loading;
    expect(useRush.getState().runs).toEqual([]);
  });
});
