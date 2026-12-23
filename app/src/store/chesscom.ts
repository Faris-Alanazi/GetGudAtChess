// Brings games in: first from the chess.com download already on this computer
// (data/chesscom, read through the dev server), then from chess.com's public feed
// for anything newer. One request at a time; stored ETags make repeat checks cheap.
import type { GameRecord } from '../contracts/types';
import { chesscomGameToRecord } from '../core';
import { dataEra, useApp } from './useApp';

const FEED = '/chesscom/pub/player'; // proxied to https://api.chess.com/pub/player by vite.config.ts

interface RawGame { uuid?: string; end_time?: number; accuracies?: unknown }

const monthOf = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

function convert(raws: unknown[], username: string): GameRecord[] {
  const out: GameRecord[] = [];
  for (const raw of raws) {
    try {
      const g = chesscomGameToRecord(raw, username);
      if (g) out.push(g);
    } catch {
      // one odd game must never stop the rest
    }
  }
  return out;
}

/** The sentence when chess.com answers but will not give the games (403 and the like). */
export const refusedMessage = (status: number) => `chess.com refused the request (${status})`;
/** The sentence when chess.com (or the app's own relay to it) cannot be reached at all. */
export const UNREACHABLE_MESSAGE = 'Could not reach chess.com.';
/** The sentence when the player deleted everything while the check ran: it then writes nothing more. */
export const DELETED_MESSAGE = 'Stopped: everything was deleted.';

const refused = (status: number) => new Error(refusedMessage(status));

/** One request to the feed; a connection that fails becomes UNREACHABLE_MESSAGE. */
async function askFeed(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(UNREACHABLE_MESSAGE);
  }
}

export async function localProfileName(): Promise<string> {
  try {
    const p = (await (await fetch('/api/local-profile')).json()) as { username?: string; url?: string };
    const fromUrl = p.url?.split('/').filter(Boolean).pop();
    if (fromUrl && p.username && fromUrl.toLowerCase() === p.username.toLowerCase()) return fromUrl;
    return p.username ?? '';
  } catch {
    return '';
  }
}

export async function syncChessCom(
  username: string,
  onProgress: (message: string) => void = () => {},
): Promise<{ added: number; total: number }> {
  const app = useApp.getState();
  await app.init();
  // "Delete everything" while this runs: nothing more is written, not even the settings
  const era = dataEra();
  const goOn = () => {
    if (dataEra() !== era) throw new Error(DELETED_MESSAGE);
  };
  let name = username.trim();
  if (!name) name = await localProfileName();
  if (!name) throw new Error('Please type your chess.com username first.');
  const lower = name.toLowerCase();
  let added = 0;

  // 1. Games already downloaded to this computer.
  const covered = new Set<string>();
  const profileName = (await localProfileName()).toLowerCase();
  if (!profileName || profileName === lower) {
    onProgress('Looking for games saved on this computer…');
    try {
      const { games: raws } = (await (await fetch('/api/local-archives')).json()) as { games: RawGame[] };
      for (const r of raws) if (r.end_time) covered.add(monthOf(r.end_time * 1000));
      const known = new Set(useApp.getState().games.map((g) => g.id));
      const todo = raws.filter((r) => !r.uuid || !known.has(r.uuid));
      // games saved before: keep chess.com's own accuracy where it gives one
      goOn();
      await useApp.getState().fillGames(convert(raws.filter((r) => r.uuid && known.has(r.uuid) && r.accuracies), name)).catch(() => 0);
      if (todo.length) {
        onProgress(`Reading ${todo.length} saved games…`);
        // Let the message paint before the heavy work.
        await new Promise((r) => setTimeout(r, 30));
        goOn();
        added += await useApp.getState().addGames(convert(todo, name));
        onProgress(`Added ${added} games from this computer.`);
      }
    } catch (e) {
      if (dataEra() !== era) throw e;
      onProgress('No saved games found on this computer.');
    }
  }
  for (const g of useApp.getState().games) {
    if (g.source === 'chesscom' && g.playerName.toLowerCase() === lower) covered.add(monthOf(g.playedAt));
  }

  // 2. Newer months from chess.com.
  const etags: Record<string, string> = { ...(useApp.getState().settings.etags ?? {}) };
  try {
    onProgress('Checking chess.com for new games…');
    const res = await askFeed(`${FEED}/${encodeURIComponent(lower)}/games/archives`);
    if (res.status === 404) throw new Error(`chess.com does not know the name "${name}".`);
    if (!res.ok) throw refused(res.status);
    const { archives = [] } = (await res.json()) as { archives?: string[] };
    const months = archives
      .map((u) => u.match(/(\d{4})\/(\d{2})$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => `${m[1]}/${m[2]}`)
      .sort();
    const newestCovered = [...covered].sort().pop() ?? '';
    const thisMonth = monthOf(Date.now());
    const todo = months.filter(
      (m) => m >= newestCovered || m >= thisMonth || (!covered.has(m) && !etags[m]),
    );
    for (let i = 0; i < todo.length; i++) {
      const m = todo[i];
      onProgress(`Checking ${m.replace('/', '-')} (${i + 1} of ${todo.length})…`);
      const r = await askFeed(`${FEED}/${encodeURIComponent(lower)}/games/${m}`, {
        headers: etags[m] ? { 'If-None-Match': etags[m] } : undefined,
        cache: 'no-store',
      });
      if (r.status === 304) continue; // nothing new this month
      // A month chess.com would not give: the check did not really work, so say so
      // (never "nothing new"). Months already read keep their progress (saved below).
      if (!r.ok) throw refused(r.status);
      const tag = r.headers.get('ETag');
      const { games = [] } = (await r.json()) as { games?: unknown[] };
      goOn();
      added += await useApp.getState().addGames(convert(games, name));
      goOn();
      await useApp.getState().fillGames(convert(games, name)).catch(() => 0);
      if (tag) etags[m] = tag;
    }
    goOn();
    await useApp.getState().saveSettings({ username: name, etags, lastSyncAt: Date.now() });
  } catch (e) {
    // Whatever went wrong, the caller hears it in words: a failed check must never look
    // like "no new games". Games already brought in stay saved.
    if (dataEra() !== era) throw new Error(DELETED_MESSAGE);
    await useApp.getState().saveSettings({ username: name, etags });
    const msg = e instanceof Error ? e.message : String(e);
    onProgress(msg);
    throw e instanceof Error ? e : new Error(msg);
  }
  const total = useApp.getState().games.length;
  onProgress(added ? `Done. ${added} new games, ${total} in all.` : `Done. Nothing new. ${total} games in all.`);
  return { added, total };
}
