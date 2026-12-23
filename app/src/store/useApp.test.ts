import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Drill, DrillCheck, GameAnalysis, LedgerEvent } from '../contracts/types';
import { DRILL_CHECK } from '../contracts/config';
import { useApp } from './useApp';

const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

/** One checked game with one costly mistake: saving it writes the analysis, then one mistake position. */
const analysis = {
  id: 'g',
  gameId: 'g',
  moves: [],
  ledger: [
    {
      id: 'g:5', gameId: 'g', ply: 5, cost: 15, bestUci: 'f1b5', bestSan: 'Bb5', playedSan: 'h3', fenBefore: FEN,
      cause: 'quiet_mistake', tags: [],
    } as unknown as LedgerEvent,
  ],
} as unknown as GameAnalysis;

/** A stand-in for the dev server: notes each request once it is done with it. Saving an analysis waits until let go. */
function fakeServer() {
  const done: string[] = [];
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const what = `${init?.method ?? 'GET'} ${url}`;
    if (what.startsWith('PUT /api/db/analyses/')) await held;
    done.push(what);
    return new Response('[]', { status: 200 });
  });
  return { done, letGo };
}

/** The check finished a game and its save is on its way when the player confirms "Delete everything". */
async function deleteWhileSaving() {
  const server = fakeServer();
  const saving = useApp.getState().saveAnalysis(analysis);
  const wiping = useApp.getState().resetAll();
  await new Promise((r) => setTimeout(r, 0));
  server.letGo();
  await Promise.allSettled([saving, wiping]);
  return server.done.filter((w) => !w.startsWith('GET'));
}

afterEach(() => vi.unstubAllGlobals());

describe('"Delete everything" while a save is on its way', () => {
  it('deletes only after that save is done, so no file of it is left behind', async () => {
    const writes = await deleteWhileSaving();
    expect(writes).toContain('PUT /api/db/analyses/g');
    expect(writes).toContain('POST /api/db/drills/bulk');
    expect(writes.at(-1)).toBe('DELETE /api/db');
  });

  it('leaves nothing of the deleted games on screen', async () => {
    await deleteWhileSaving();
    expect(useApp.getState().analyses).toEqual({});
    expect(useApp.getState().drills).toEqual([]);
  });
});

describe('saving an analysis: the game\'s mistake positions follow its new list of costly moves', () => {
  const drill = { id: 'g:5', kind: 'mistake', gameId: 'g', ply: 5, fen: FEN, sideToMove: 'white', acceptedUci: ['f1b5'], bestSan: 'Bb5',
    playedSan: 'h3', cause: 'quiet_mistake', tags: [], createdAt: 1, box: 3, dueAt: 2, attempts: 4, correct: 3 } as Drill;
  const check = { id: 'g:5', version: DRILL_CHECK.version, nodes: DRILL_CHECK.nodes, checkedAt: 1, clear: true, accepted: ['f1b5'], good: [], lines: [] } as DrillCheck;
  const withEvent = (over: Partial<LedgerEvent>) => ({ ...analysis, ledger: [{ ...analysis.ledger[0], ...over }] }) as GameAnalysis;
  function server() {
    const writes: { what: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET') writes.push({ what: `${init.method} ${url}`, body: init.body ? JSON.parse(String(init.body)) : undefined });
      return new Response('[]', { status: 200 });
    });
    return writes;
  }

  it('retires a drill whose move is no longer costly, keeping its history, and deletes nothing', async () => {
    useApp.setState({ drills: [drill], drillChecks: { 'g:5': check } });
    const writes = server();
    await useApp.getState().saveAnalysis(withEvent({ cost: 3 }));
    expect(useApp.getState().drills).toEqual([{ ...drill, retired: true }]);
    expect(writes.map((w) => w.what)).toEqual(['PUT /api/db/analyses/g', 'POST /api/db/drills/bulk']);
  });

  it('gives a drill whose best move changed the new answer and marks its engine check as out of date', async () => {
    useApp.setState({ drills: [drill], drillChecks: { 'g:5': check } });
    const writes = server();
    await useApp.getState().saveAnalysis(withEvent({ bestUci: 'f1c4', bestSan: 'Bc4' }));
    expect(useApp.getState().drills).toEqual([{ ...drill, acceptedUci: ['f1c4'], bestSan: 'Bc4' }]);
    expect(useApp.getState().drillChecks['g:5'].version).not.toBe(DRILL_CHECK.version);
    expect(writes.map((w) => w.what)).toContain('PUT /api/db/drill_checks/g%3A5');
  });
});

describe('the missions', () => {
  const mission = (id: string, from: number) => ({ id, from, to: from + 5, kind: 'unsafe', targets: {}, why: { n: 0, of: 0 } }) as const;
  it('are saved under the week they began in, newest first, and "Delete everything" forgets them', async () => {
    const server = fakeServer();
    server.letGo();
    await useApp.getState().saveMission(mission('2027-W01', 10));
    await useApp.getState().saveMission(mission('2027-W02', 20));
    await useApp.getState().saveMission(mission('2027-W01', 10));
    expect(useApp.getState().missions.map((m) => m.id)).toEqual(['2027-W02', '2027-W01']);
    expect(server.done.filter((w) => w.startsWith('PUT'))).toContain('PUT /api/db/missions/2027-W02');
    await useApp.getState().resetAll();
    expect(useApp.getState().missions).toEqual([]);
  });
});
