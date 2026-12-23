import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../contracts/types';

/** The run's engines are replaced by a stand-in that only hands over the finished game when the test says so. */
type Hooks = { onGameDone(a: GameAnalysis): Promise<void>; workerUrl?: string; stamp?: string; budgets?: { pass1Nodes: number } };
let hooks: Hooks | null = null;
let started: string[] = [];
vi.mock('../../core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core')>()),
  AnalysisRunner: class {
    constructor(o: Hooks) {
      hooks = o;
    }
    start(games: GameRecord[]) { started = games.map((g) => g.id); }
    stop() {}
    pause() {}
    resume() {}
  },
}));

import { useApp } from '../../store/useApp';
import { PAST_REST } from '../../engine/timing';
import { REST_PLAN, useRun } from './runStore';

const game = { id: 'g', plyCount: 40, playedAt: 1 } as GameRecord;
const analysis = { id: 'g', gameId: 'g', moves: [], ledger: [] } as unknown as GameAnalysis;

/** A stand-in for the dev server: notes every save of an analysis; while `failing`, those saves fail. */
const server = { failing: false, saves: [] as string[] };

beforeEach(() => {
  server.failing = false;
  server.saves = [];
  vi.stubGlobal('window', { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const what = `${init?.method ?? 'GET'} ${url}`;
    if (what.startsWith('PUT /api/db/analyses/')) {
      server.saves.push(what);
      if (server.failing) return new Response('{"error":"gone"}', { status: 500 });
    }
    return new Response('[]', { status: 200 });
  });
  useApp.setState({ games: [game], analyses: {}, drills: [] });
});

afterEach(() => {
  useRun.getState().stop();
  vi.unstubAllGlobals();
});

describe('stopping the check before "Delete everything"', () => {
  it('does not keep a save that failed after the stop, to save it again later', async () => {
    useRun.getState().start();
    server.failing = true;
    const saving = hooks!.onGameDone(analysis); // the save is on its way...
    useRun.getState().stop(); // ...when the player deletes everything, and the folder goes from under it
    await saving;
    server.failing = false;
    server.saves = [];
    await useRun.getState().continueRun();
    expect(server.saves).not.toContain('PUT /api/db/analyses/g');
  });

  it('forgets the games that could not be saved before the stop', async () => {
    useRun.getState().start();
    server.failing = true;
    await hooks!.onGameDone(analysis); // the save failed: the run pauses and keeps the game to save it later
    expect(useRun.getState().problem).toBe('save');
    useRun.getState().stop(); // the player deletes everything instead
    server.failing = false;
    server.saves = [];
    await useRun.getState().continueRun();
    expect(server.saves).not.toContain('PUT /api/db/analyses/g');
  });

  it('does not start a new run when the stop comes while "Continue" is saving', async () => {
    useRun.getState().start();
    server.failing = true;
    await hooks!.onGameDone(analysis); // the save failed: the run pauses and asks the player to continue
    server.failing = false;
    const continuing = useRun.getState().continueRun(); // the player continues: the kept game is on its way...
    useRun.getState().stop(); // ...when the player deletes everything
    await continuing;
    expect(useRun.getState().status).toBe('stopped');
  });
});

describe('engine settings in a run', () => {
  const g2 = { id: 'h', plyCount: 30, playedAt: 2 } as GameRecord;
  const done = (id: string, budgetVersion: string) => ({ ...analysis, id, gameId: id, budgetVersion }) as GameAnalysis;

  it('takes the engine and strength from the settings once, at the start', () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    useApp.setState({ settings: { ...useApp.getState().settings, engine: 'full', strength: 'fast' } });
    useRun.getState().start();
    expect(hooks?.workerUrl).toBe('/engine/sf/stockfish-19-single.js');
    expect(hooks?.stamp).toBe('sf19-full-62.5k-250k-v2');
    expect(hooks?.budgets?.pass1Nodes).toBe(62_500);
    expect(JSON.parse(localStorage.getItem('cc-analysis-run') ?? '{}').ch).toEqual({ engine: 'full', strength: 'fast', lines: 3 });
  });
  it('takes the grading lines too: 5 lines get their own stamp and budgets', () => {
    useApp.setState({ settings: { ...useApp.getState().settings, engine: 'full', strength: 'fast', gradingLines: 5 } });
    useRun.getState().start();
    expect(hooks?.stamp).toBe('sf19-full-62.5k-250k-l5-v2');
    expect(hooks?.budgets).toEqual({ pass1Nodes: 62_500, pass1Lines: 5, pass2Nodes: 250_000, pass2Lines: 5 });
    useApp.setState({ settings: { ...useApp.getState().settings, gradingLines: undefined } });
  });
  it('a game analysed with another engine of the same grading does not wait; Re-check all takes it', () => {
    useApp.setState({
      games: [game, g2],
      analyses: { g: done('g', 'sf19-lite-250k-1m-v2'), h: done('h', 'sf19-full-250k-1m-v2') },
      settings: { ...useApp.getState().settings, engine: 'full', strength: 'standard' },
    });
    useRun.getState().start();
    expect(useRun.getState().status).toBe('finished');
    useRun.getState().recheckAll();
    expect(started).toEqual(['g']);
  });
});

describe('"Re-check this game" (the review\'s ⚙)', () => {
  const done = (budgetVersion: string) => ({ ...analysis, budgetVersion }) as GameAnalysis;

  it('analyses that one game again with the chosen engine and strength', () => {
    useApp.setState({ games: [game], analyses: { g: done('sf19-lite-250k-1m-v2') } });
    expect(useRun.getState().checkGame('g', { engine: 'full', strength: 'maximum' })).toBe(true);
    expect(started).toEqual(['g']);
    expect(hooks?.stamp).toBe('sf19-full-4m-16m-v2');
  });
  it('never stops a run that is going', () => {
    useApp.setState({ games: [game, { id: 'h', plyCount: 30, playedAt: 2 } as GameRecord], analyses: {} });
    useRun.getState().start();
    useRun.setState({ status: 'running' });
    started = [];
    expect(useRun.getState().checkGame('g', { engine: 'full', strength: 'maximum' })).toBe(false);
    expect(started).toEqual([]);
  });
});

describe('the rest of a past run', () => {
  it('is the app\'s hourly rest (engine/timing.ts reads past runs with it)', () => {
    expect(PAST_REST).toEqual(REST_PLAN);
  });
});
