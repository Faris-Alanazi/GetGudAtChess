// The automatic check for new games must not start the engines on games that were just deleted.
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ started: [] as unknown[], duringSync: () => {} }));
vi.mock('./chesscom', () => ({
  syncChessCom: async () => {
    h.duringSync();
    return { added: 1, total: 1 };
  },
}));
vi.mock('../ui/analyse/runStore', () => ({
  useRun: { getState: () => ({ status: 'idle', start: (o: unknown) => h.started.push(o) }) },
}));

import type { GameRecord } from '../contracts/types';
import { autoCheck, useAutoCheck } from './autoSync';
import { defaultSettings } from './defaults';
import { useApp } from './useApp';

describe('the automatic check for new games', () => {
  it('starts no engine run when everything was deleted while it saved', async () => {
    useApp.setState({
      init: async () => {},
      settings: { ...defaultSettings(), username: 'tester', analyseOnThisDevice: true },
      games: [],
    });
    h.duringSync = () => {
      // the check brought in one game, and its last save was on its way when "Delete everything" began
      useApp.setState({ games: [{ id: 'g1', playedAt: 1, plyCount: 40 } as GameRecord] });
      useApp.setState({ era: useApp.getState().era + 1 });
    };
    await autoCheck();
    expect(h.started).toEqual([]);
    expect(useAutoCheck.getState().notice).toBeNull();
  });
});
