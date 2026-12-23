// "Check for new games" must tell the truth: a refusal or no connection is an error in words,
// and "nothing new" only comes back when chess.com really answered. Fake fetch, no network.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  games: [] as { id: string; source: string; playerName: string; playedAt: number }[],
  settings: { username: 'tester', etags: {} as Record<string, string> },
  saved: [] as unknown[],
}));

vi.mock('./useApp', () => {
  const api = {
    get games() { return state.games; },
    get settings() { return state.settings; },
    init: async () => {},
    addGames: async (list: unknown[]) => list.length,
    fillGames: async () => 0,
    saveSettings: async (s: unknown) => { state.saved.push(s); },
  };
  return { useApp: { getState: () => api }, dataEra: () => 0 };
});

import { syncChessCom, UNREACHABLE_MESSAGE, refusedMessage } from './chesscom';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const thisMonth = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** A fake fetch: the app's own local routes answer normally, chess.com's feed answers with `feed`. */
function fakeFetch(feed: (url: string) => Response | Promise<Response>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/local-profile') return json({ username: 'tester' });
    if (url === '/api/local-archives') return json({ games: [] });
    if (url.startsWith('/chesscom/')) return feed(url);
    throw new Error(`unexpected request ${url}`);
  });
}

beforeEach(() => {
  state.saved = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('syncChessCom tells the truth', () => {
  it('a 403 from chess.com is an error in words, not "nothing new"', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => new Response('Forbidden', { status: 403 })));
    const messages: string[] = [];
    await expect(syncChessCom('tester', (m) => messages.push(m))).rejects.toThrow('chess.com refused the request (403)');
    expect(messages.some((m) => /nothing new/i.test(m))).toBe(false);
  });

  it('carries the real status number', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => new Response('', { status: 429 })));
    await expect(syncChessCom('tester')).rejects.toThrow(refusedMessage(429));
    expect(refusedMessage(429)).toBe('chess.com refused the request (429)');
  });

  it('a refused month (after the list worked) is also an error', async () => {
    vi.stubGlobal('fetch', fakeFetch((url) =>
      url.endsWith('/archives')
        ? json({ archives: [`https://api.chess.com/pub/player/tester/games/${thisMonth()}`] })
        : new Response('', { status: 403 })));
    await expect(syncChessCom('tester')).rejects.toThrow('chess.com refused the request (403)');
  });

  it('a network failure says it could not reach chess.com', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => { throw new TypeError('fetch failed'); }));
    await expect(syncChessCom('tester')).rejects.toThrow(UNREACHABLE_MESSAGE);
    expect(UNREACHABLE_MESSAGE).toBe('Could not reach chess.com.');
  });

  it('a clean, empty answer still gives "nothing new"', async () => {
    vi.stubGlobal('fetch', fakeFetch((url) =>
      url.endsWith('/archives')
        ? json({ archives: [`https://api.chess.com/pub/player/tester/games/${thisMonth()}`] })
        : json({ games: [] })));
    const messages: string[] = [];
    const r = await syncChessCom('tester', (m) => messages.push(m));
    expect(r.added).toBe(0);
    expect(messages.at(-1)).toMatch(/Nothing new/);
    expect(state.saved.at(-1)).toMatchObject({ username: 'tester', lastSyncAt: expect.any(Number) });
  });

  it('an empty list of months is also a clean "nothing new"', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => json({ archives: [] })));
    await expect(syncChessCom('tester')).resolves.toMatchObject({ added: 0 });
  });
});
