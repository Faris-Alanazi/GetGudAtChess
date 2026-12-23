// "Delete everything" while other work still runs: that work must write nothing more.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameAnalysis, GameRecord } from '../contracts/types';

/** The recount itself is replaced: every analysis needs it, and the test says what happens while it runs. */
const recount = vi.hoisted(() => ({ calls: 0, during: () => {} }));
vi.mock('../core/opponent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../core/opponent')>()),
  isCounted: () => false,
  recount: () => {
    recount.calls++;
    recount.during();
    return {};
  },
}));

import { DELETED_MESSAGE, syncChessCom } from './chesscom';
import { fillOpponentSides } from './opponentSides';
import { useApp } from './useApp';

const thisMonth = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

/** One game of the player's, as chess.com sends it. */
const rawGame = {
  uuid: 'u1', url: 'https://www.chess.com/game/live/1', rules: 'chess', pgn: '1. e4 e5 2. Nf3 Nc6 *',
  time_class: 'blitz', time_control: '180', end_time: Math.floor(Date.now() / 1000),
  white: { username: 'tester', result: 'win', rating: 1200 }, black: { username: 'other', result: 'resigned', rating: 1210 },
};

/** A stand-in for the dev server and chess.com. Notes every write; the month of games waits until let go. */
function fakeServer() {
  const writes: string[] = [];
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  let asked = () => {};
  const monthAsked = new Promise<void>((r) => (asked = r));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (method !== 'GET') {
      writes.push(`${method} ${url}`);
      return json({});
    }
    if (url === '/api/local-profile') return json({ username: 'tester' });
    if (url === '/api/local-archives') return json({ games: [] });
    if (url.endsWith('/games/archives')) return json({ archives: [`https://api.chess.com/pub/player/tester/games/${thisMonth()}`] });
    if (url.startsWith('/chesscom/')) {
      asked();
      await held;
      return json({ games: [rawGame] });
    }
    return json([]);
  });
  return { writes, letGo, monthAsked };
}

beforeEach(() => {
  recount.calls = 0;
  recount.during = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('"Delete everything" while other work still runs', () => {
  it('a check for new games that is running when everything is deleted adds no game back and saves no settings', async () => {
    const server = fakeServer();
    const outcome = syncChessCom('tester').then(() => 'finished', (e: Error) => e.message);
    await server.monthAsked; // the games of this month are on their way...
    await useApp.getState().resetAll(); // ...when the player deletes everything
    const afterDelete = server.writes.length;
    server.letGo();
    const said = await outcome;
    expect(server.writes.slice(afterDelete)).toEqual([]);
    expect(useApp.getState().games).toEqual([]);
    expect(useApp.getState().settings.username).toBe('');
    expect(said).toBe(DELETED_MESSAGE);
  });

  it('the background recount stops when everything is deleted', async () => {
    const server = fakeServer();
    const game = (id: string, playedAt: number) => ({ id, playedAt, plyCount: 40 }) as GameRecord;
    const analysis = (id: string) => ({ id, gameId: id, moves: [], ledger: [] }) as unknown as GameAnalysis;
    useApp.setState({ games: [game('a', 2), game('b', 1)], analyses: { a: analysis('a'), b: analysis('b') }, drills: [] });
    // "Delete everything" begins while the first game is being counted: its very first step raises the era
    recount.during = () => useApp.setState({ era: useApp.getState().era + 1 });
    await fillOpponentSides();
    expect(server.writes).toEqual([]);
    expect(recount.calls).toBe(1);
  });
});
