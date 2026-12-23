// The worldwide move numbers for a position. Known already: the positions of the openings course, whose numbers come
// with the app (course/worldFile.ts), and every position asked in this visit. Any other is asked once
// (GET /api/explorer, server/explorer/explorer.ts; the server keeps every answer on disk too). While the player
// steps quickly through moves, it waits a moment, so only the position he stops on is asked.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { noWorld, type WorldAnswer } from '../contracts/explorer';

const known = new Map<string, WorldAnswer>();
const listeners = new Set<() => void>();
const keyOf = (fen: string) => fen.trim().split(/\s+/).slice(0, 4).join(' ');
const WAIT_MS = 250;

/** Adds answers that came with the app. The first answer for a position stays. */
export function seedWorld(answers: Iterable<readonly [key: string, answer: WorldAnswer]>): void {
  let news = false;
  for (const [key, a] of answers) {
    if (known.has(key)) continue;
    known.set(key, a);
    news = true;
  }
  if (news) listeners.forEach((tell) => tell());
}

/** What is known about a position without asking anyone. */
export const knownWorld = (fen: string): WorldAnswer | null => known.get(keyOf(fen)) ?? null;

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
};

/** knownWorld for a page: it shows the numbers as soon as they are there, and never asks Lichess. */
export function useKnownWorld(fen: string | null | undefined): WorldAnswer | null {
  return useSyncExternalStore(subscribe, useCallback(() => (fen ? knownWorld(fen) : null), [fen]));
}

export function useWorld(fen: string | null | undefined, enabled = true): { answer: WorldAnswer | null; loading: boolean } {
  const key = enabled && fen ? keyOf(fen) : '';
  const have = useKnownWorld(key || null);
  // an answer without numbers (no key, no connection) is not kept: the next visit to the position asks again
  const [failed, setFailed] = useState<{ key: string; answer: WorldAnswer } | null>(null);
  useEffect(() => {
    if (!key || known.has(key)) return;
    let gone = false;
    const t = setTimeout(() => {
      if (known.has(key)) return; // it came with the app in the meantime
      fetch(`/api/explorer?fen=${encodeURIComponent(`${key} 0 1`)}`)
        .then((r) => (r.ok ? (r.json() as Promise<WorldAnswer>) : noWorld('offline')))
        .catch(() => noWorld('offline'))
        .then((a) => {
          if (a.status === 'ok') seedWorld([[key, a]]);
          else if (!gone) setFailed({ key, answer: a });
        });
    }, WAIT_MS);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [key]);
  const answer = have ?? (key && failed?.key === key ? failed.answer : null);
  return { answer, loading: !!key && !answer };
}
