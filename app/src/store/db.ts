// Talks to the file store in the dev server (server/fileStore.ts).
// Collections: 'games', 'analyses', 'drills', 'kv' (the settings record has id 'settings'), 'paused_games' (games
// against the bot that are not over, ui/play/paused.ts), and more.

/** `keepalive`: the browser finishes the request even if the page is closing (a paused game saved as the tab closes). */
export async function apiCall<T>(method: string, url: string, body?: unknown, keepalive?: boolean): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(keepalive ? { keepalive: true } : {}),
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* keep the status */
    }
    throw new Error(`Could not save or load data (${msg})`);
  }
  return (await res.json()) as T;
}

const call = apiCall;
const col = (c: string) => `/api/db/${encodeURIComponent(c)}`;

/** Saves on their way. "Delete everything" waits for them: one that landed after it would leave a file behind. */
const onTheirWay = new Set<Promise<unknown>>();
function track<T>(p: Promise<T>): Promise<T> {
  onTheirWay.add(p);
  const done = () => void onTheirWay.delete(p);
  p.then(done, done);
  return p;
}

export const db = {
  getAll<T>(c: string): Promise<T[]> {
    return call<T[]>('GET', col(c));
  },
  put<T extends { id: string }>(c: string, v: T, o?: { keepalive?: boolean }): Promise<void> {
    return track(call('PUT', `${col(c)}/${encodeURIComponent(v.id)}`, v, o?.keepalive).then(() => {}));
  },
  putMany<T extends { id: string }>(c: string, vs: T[]): Promise<void> {
    return track((async () => {
      // Send in chunks so one request never grows huge.
      for (let i = 0; i < vs.length; i += 200) await call('POST', `${col(c)}/bulk`, vs.slice(i, i + 200));
    })());
  },
  remove(c: string, id: string): Promise<void> {
    return track(call('DELETE', `${col(c)}/${encodeURIComponent(id)}`).then(() => {}));
  },
  /** Counts a save of several steps (an analysis, then its mistake positions) as one, from its first step to its last. */
  track,
  /** Resolves once every save on its way is done (failed ones too). */
  async settle(): Promise<void> {
    while (onTheirWay.size) await Promise.allSettled([...onTheirWay]);
  },
  async clear(c: string): Promise<void> {
    await call('DELETE', col(c));
  },
  /** Every kind of saved record, the coach's too ("Delete everything"). */
  async clearAll(): Promise<void> {
    await call('DELETE', '/api/db');
  },
};

export async function exportEverything(): Promise<unknown> {
  return call('GET', '/api/export');
}

export async function importEverything(data: unknown): Promise<{ records: number }> {
  return call('POST', '/api/import', data);
}
