// Paused games are kept like every other saved record: as files of the dev server's file store (local-data/paused_games),
// never only in the browser. So they survive closing the browser, are part of Settings' backup and restore (which take
// every collection), and "Delete everything" removes them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POSITION } from 'chess.js';
import { forgetPausedMemory, GONE_REV, useApp } from './useApp';
import { PAUSED_COLLECTION, type PausedGame } from '../ui/play/paused';

const paused = (id: string, updatedAt: number, moves = 2): PausedGame => ({
  id, startedAt: 1, updatedAt, mode: 'normal', base: 300, inc: 3, playerColor: 'white', level: 3, startFen: DEFAULT_POSITION,
  moves: [{ san: 'e4', uci: 'e2e4', clock: 300 }, { san: 'e5', uci: 'e7e5', clock: 299 }].slice(0, moves),
  clocks: { white: 290_000, black: 280_000 }, plyClocks: [], takebacks: 0, looksUsed: false, practiceId: `practice-${id}`,
});

interface Call { what: string; body?: unknown; keepalive?: boolean }

/** A stand-in for the dev server. `slow` holds the first PUT until let go, to see that saves keep their order. */
function fakeServer(o: { slow?: boolean; stored?: PausedGame[] } = {}) {
  const calls: Call[] = [];
  let letGo = () => {};
  const held = new Promise<void>((r) => (letGo = r));
  let first = true;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const what = `${init?.method ?? 'GET'} ${url}`;
    if (o.slow && first && what.startsWith('PUT')) {
      first = false;
      await held;
    }
    calls.push({ what, body: init?.body ? JSON.parse(String(init.body)) : undefined, keepalive: init?.keepalive });
    const list = what === `GET /api/db/${PAUSED_COLLECTION}` ? o.stored ?? [] : [];
    return new Response(JSON.stringify(what.startsWith('GET') ? list : { ok: true }), { status: 200 });
  });
  return { calls, letGo };
}

afterEach(() => {
  vi.unstubAllGlobals();
  useApp.setState({ paused: [], goneElsewhere: {}, wipedElsewhere: 0 });
  forgetPausedMemory();
});

describe('paused games are saved on disk, by the file store', () => {
  it('a save writes the game to the paused_games collection and shows it, newest first', async () => {
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-1', 100));
    await useApp.getState().savePaused(paused('play-2', 200));
    expect(server.calls.map((c) => c.what)).toEqual([`PUT /api/db/${PAUSED_COLLECTION}/play-1`, `PUT /api/db/${PAUSED_COLLECTION}/play-2`]);
    expect(server.calls[0].body).toMatchObject({ id: 'play-1', updatedAt: 100, moves: [{ san: 'e4' }, { san: 'e5' }] });
    expect(useApp.getState().paused.map((p) => p.id)).toEqual(['play-2', 'play-1']);
  });

  it('saving the same game again replaces it', async () => {
    fakeServer();
    await useApp.getState().savePaused(paused('play-1', 100, 1));
    await useApp.getState().savePaused(paused('play-1', 300, 2));
    expect(useApp.getState().paused).toHaveLength(1);
    expect(useApp.getState().paused[0]).toMatchObject({ updatedAt: 300, moves: [{}, {}] });
  });

  it('saves land in the order they were made, even when one is slow (the newest move is never overwritten by an older one)', async () => {
    const server = fakeServer({ slow: true });
    const a = useApp.getState().savePaused(paused('play-1', 100, 1));
    await new Promise((r) => setTimeout(r, 0));   // the first save is on its way, held by the server
    const b = useApp.getState().savePaused(paused('play-1', 200, 2));
    const c = useApp.getState().removePaused('play-1');
    await new Promise((r) => setTimeout(r, 0));
    expect(server.calls).toEqual([]);
    server.letGo();
    await Promise.all([a, b, c]);
    // the save made while the first was on its way is skipped: the game was removed before its turn came
    expect(server.calls.map((x) => `${x.what} ${(x.body as PausedGame | undefined)?.updatedAt ?? ''}`.trim())).toEqual([
      `PUT /api/db/${PAUSED_COLLECTION}/play-1 100`,
      `PUT /api/db/${PAUSED_COLLECTION}/play-1`,
    ]);
    expect(server.calls[1].body).toEqual({ id: 'play-1', rev: GONE_REV, gone: true });
  });

  it('the save made when the page is left asks the browser to finish it even as the page closes', async () => {
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-1', 100), { keepalive: true });
    expect(server.calls[0].keepalive).toBe(true);
  });

  it('that save goes out at once, even while an earlier save is on its way (code that waits never runs once the page is gone)', async () => {
    const server = fakeServer({ slow: true });
    const a = useApp.getState().savePaused(paused('play-1', 100, 1));
    await new Promise((r) => setTimeout(r, 0));   // the first save is on its way, held by the server
    const b = useApp.getState().savePaused(paused('play-1', 200, 2), { keepalive: true });
    const c = useApp.getState().removePaused('play-1');
    await new Promise((r) => setTimeout(r, 0));
    expect(server.calls.map((x) => (x.body as PausedGame).updatedAt)).toEqual([200]);
    expect(server.calls[0].keepalive).toBe(true);
    server.letGo();
    await Promise.all([a, b, c]);
    // a later write still waits for it
    expect(server.calls.at(-1)!.body).toEqual({ id: 'play-1', rev: GONE_REV, gone: true });
  });

  it('Delete takes the game off the list and leaves only a small marker on disk', async () => {
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-1', 100));
    await useApp.getState().removePaused('play-1');
    expect(server.calls.at(-1)!.what).toBe(`PUT /api/db/${PAUSED_COLLECTION}/play-1`);
    expect(server.calls.at(-1)!.body).toEqual({ id: 'play-1', rev: GONE_REV, gone: true });
    expect(useApp.getState().paused).toEqual([]);
  });

  it('a failed save says so to the page that made it', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'disk full' }), { status: 500 }));
    await expect(useApp.getState().savePaused(paused('play-1', 100))).rejects.toThrow(/disk full/);
    // the next save is not blocked by the failed one
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-2', 200));
    expect(server.calls.map((c) => c.what)).toEqual([`PUT /api/db/${PAUSED_COLLECTION}/play-2`]);
  });

  it('"Delete everything" waits for a paused game\'s save on its way, then deletes every collection, and the list empties', async () => {
    const server = fakeServer({ slow: true });
    const saving = useApp.getState().savePaused(paused('play-1', 100));
    const wiping = useApp.getState().resetAll();
    await new Promise((r) => setTimeout(r, 0));
    server.letGo();
    await Promise.allSettled([saving, wiping]);
    const writes = server.calls.map((c) => c.what).filter((w) => !w.startsWith('GET'));
    expect(writes).toEqual([`PUT /api/db/${PAUSED_COLLECTION}/play-1`, 'DELETE /api/db']);
    expect(useApp.getState().paused).toEqual([]);
  });
});

describe('opening the app', () => {
  it('loads the paused games from disk, newest first, without the markers of removed games', async () => {
    const marker = { id: 'play-4', rev: GONE_REV, gone: true } as unknown as PausedGame;
    const server = fakeServer({ stored: [paused('play-1', 100), marker, paused('play-3', 300), paused('play-2', 200)] });
    await useApp.getState().init();
    expect(useApp.getState().paused.map((p) => p.id)).toEqual(['play-3', 'play-2', 'play-1']);
    // and a removed game is never saved again from this page
    await useApp.getState().savePaused(paused('play-4', 400));
    expect(server.calls.filter((c) => c.what.startsWith('PUT'))).toEqual([]);
  });
});

// Found in a review: the save made when the page is
// hidden goes out at once; a save still waiting in line behind a slow one was then sent after it and, being older,
// overwrote it on disk.
describe('an older save never lands after a newer one', () => {
  it('every save carries a number that only grows', async () => {
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-1', 100, 1));
    await useApp.getState().savePaused(paused('play-1', 100, 2));
    const revs = server.calls.map((c) => (c.body as PausedGame).rev!);
    expect(revs).toHaveLength(2);
    expect(revs[1]).toBeGreaterThan(revs[0]);
  });

  it('a save waiting in line is skipped once a newer save of the same game went out (the page was hidden meanwhile)', async () => {
    const server = fakeServer({ slow: true });
    const x = useApp.getState().savePaused(paused('play-1', 100, 1));   // on its way, held by the server
    await new Promise((r) => setTimeout(r, 0));
    const a = useApp.getState().savePaused(paused('play-1', 200, 1));   // waits behind it
    const k = useApp.getState().savePaused(paused('play-1', 300, 2), { keepalive: true }); // the page is hidden: at once
    await new Promise((r) => setTimeout(r, 0));
    server.letGo();
    await Promise.all([x, a, k]);
    // the waiting save (200) is never sent: the newest one (300) already holds everything it had
    expect(server.calls.map((c) => (c.body as PausedGame).updatedAt)).toEqual([300, 100]);
  });

  it('saves of another game still go out', async () => {
    const server = fakeServer({ slow: true });
    const x = useApp.getState().savePaused(paused('play-1', 100));
    await new Promise((r) => setTimeout(r, 0));
    const b = useApp.getState().savePaused(paused('play-2', 200));
    server.letGo();
    await Promise.all([x, b]);
    expect(server.calls.map((c) => (c.body as PausedGame).id)).toEqual(['play-1', 'play-2']);
  });
});

// Found in a review: a game resigned, finished or deleted in one tab came back as "Paused" when
// another tab that still had it open saved it again; "Delete everything" likewise.
describe('a removed game never comes back from another tab', () => {
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  };
  let other: BroadcastChannel | null = null;
  afterEach(() => {
    other?.close();
    other = null;
  });
  /** Another tab of the app, as the browser connects them. */
  function otherTab() {
    const heard: unknown[] = [];
    other = new BroadcastChannel('paused-games');
    other.onmessage = (e) => heard.push(e.data);
    return { heard, say: (news: unknown) => other!.postMessage(news) };
  }

  it('a save of a removed game is not sent and does not put it back on the list', async () => {
    const server = fakeServer();
    await useApp.getState().removePaused('play-7');
    await useApp.getState().savePaused(paused('play-7', 500));
    expect(server.calls.map((c) => c.body)).toEqual([{ id: 'play-7', rev: GONE_REV, gone: true }]);
    expect(useApp.getState().paused).toEqual([]);
  });

  it('the other tabs hear that a game is gone, and why', async () => {
    fakeServer();
    const tab = otherTab();
    await useApp.getState().removePaused('play-8', 'over');
    await until(() => tab.heard.length > 0);
    expect(tab.heard).toEqual([{ gone: 'play-8', why: 'over' }]);
  });

  it('a game removed in another tab leaves this tab\'s list, is marked for the Play page, and is never saved here again', async () => {
    const server = fakeServer();
    useApp.setState({ paused: [paused('play-9', 100), paused('play-5', 50)] });
    otherTab().say({ gone: 'play-9', why: 'deleted' });
    await until(() => useApp.getState().paused.length === 1);
    expect(useApp.getState().paused.map((p) => p.id)).toEqual(['play-5']);
    expect(useApp.getState().goneElsewhere).toEqual({ 'play-9': 'deleted' });
    await useApp.getState().savePaused(paused('play-9', 200), { keepalive: true });
    expect(server.calls).toEqual([]);
  });

  it('"Delete everything" in another tab: games started before it are no longer saved here; a new game is', async () => {
    const server = fakeServer();
    useApp.setState({ paused: [paused('play-10', 100)] });
    const at = Date.now();
    otherTab().say({ wiped: at });
    await until(() => useApp.getState().wipedElsewhere > 0);
    expect(useApp.getState().paused).toEqual([]);
    expect(useApp.getState().wipedElsewhere).toBe(at);
    await useApp.getState().savePaused(paused('play-10', 200));
    expect(server.calls).toEqual([]);
    await useApp.getState().savePaused({ ...paused('play-11', 300), startedAt: at + 1 });
    expect(server.calls.map((c) => (c.body as PausedGame).id)).toEqual(['play-11']);
  });

  it('"Delete everything" here tells the other tabs', async () => {
    fakeServer();
    const tab = otherTab();
    await useApp.getState().resetAll();
    await until(() => tab.heard.length > 0);
    expect(tab.heard).toEqual([{ wiped: expect.any(Number) }]);
  });
});

// Found in a review: taken back to the very start, nothing was saved, so the paused copy kept
// the moves he took back (and no take-back), and Continue brought them back.
describe('taken back to the very start', () => {
  it('the paused copy is put aside, and the game is saved again once he plays on', async () => {
    const server = fakeServer();
    await useApp.getState().savePaused(paused('play-12', 100));
    await useApp.getState().unsavePaused('play-12');
    expect(useApp.getState().paused).toEqual([]);
    const aside = server.calls.at(-1)!.body as { id: string; rev: number; gone: boolean };
    expect(aside).toMatchObject({ id: 'play-12', gone: true });
    expect(aside.rev).toBeLessThan(GONE_REV); // not removed for good: a newer save replaces it
    await useApp.getState().savePaused(paused('play-12', 200));
    const again = server.calls.at(-1)!.body as PausedGame;
    expect(again.updatedAt).toBe(200);
    expect(again.rev!).toBeGreaterThan(aside.rev);
    expect(useApp.getState().paused.map((p) => p.id)).toEqual(['play-12']);
  });
  it('a game with no paused copy writes nothing', async () => {
    const server = fakeServer();
    await useApp.getState().unsavePaused('play-13');
    expect(server.calls).toEqual([]);
  });
});
