import { describe, expect, it, vi } from 'vitest';

const saved: Record<string, unknown> = {
  old: { id: 'old', at: 5, answers: [{ mode: 'square', target: 'e4', side: 'white', ms: 900, ok: true, at: 5 }] },
};
const put = vi.fn(async (_c: string, v: { id: string }) => { saved[v.id] = v; });
vi.mock('../store/db', () => ({
  db: {
    getAll: vi.fn(async (c: string) => (c === 'notation_sessions' ? Object.values(saved) : [])),
    put: (c: string, v: { id: string }) => put(c, v),
  },
}));

import { NOTATION_SESSIONS, useNotation } from './store';

describe('notation store', () => {
  it('loads every saved answer', async () => {
    await useNotation.getState().load();
    expect(useNotation.getState().loaded).toBe(true);
    expect(useNotation.getState().history.map((a) => a.target)).toEqual(['e4']);
  });

  it('keeps each answer in the session and saves the session, so a refresh finds it', async () => {
    const s = useNotation.getState();
    s.begin(100);
    await s.answer({ mode: 'move', target: 'Qd8', side: 'black', ms: 1200, ok: true, at: 101, piece: 'queen' });
    expect(put).toHaveBeenLastCalledWith(NOTATION_SESSIONS, expect.objectContaining({ id: 'nt-100', at: 100 }));
    expect(useNotation.getState().session.map((a) => a.target)).toEqual(['Qd8']);
    // a fresh load (the refresh) brings both back
    useNotation.setState({ history: [], loaded: false });
    await useNotation.getState().load();
    expect(useNotation.getState().history.map((a) => a.target).sort()).toEqual(['Qd8', 'e4']);
  });

  it('finish starts a new session; the old answers stay in the history', async () => {
    const s = useNotation.getState();
    await s.finish(200);
    expect(useNotation.getState().session).toEqual([]);
    expect(useNotation.getState().history.some((a) => a.target === 'Qd8')).toBe(true);
  });
});
