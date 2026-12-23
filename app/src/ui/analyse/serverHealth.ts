// Watches the app's helper program (the local server that saves data and runs the coach).
// A small request every 10 seconds; after two failures in a row the app says the helper has stopped.
import { useSyncExternalStore } from 'react';

const CHECK_URL = '/api/db/kv';
const EVERY_MS = 10_000;
const TIMEOUT_MS = 4_000;
const FAILS_FOR_DOWN = 2;

export const SERVER_DOWN_MESSAGE =
  "The app's helper program has stopped. Start GetGudAtChess again with its start file, then refresh this page. Your saved work is safe.";

let down = false;
let fails = 0;
const listeners = new Set<() => void>();

function setDown(v: boolean): void {
  if (v === down) return;
  down = v;
  listeners.forEach((f) => f());
}

export function isServerDown(): boolean {
  return down;
}

export function onServerChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** One check. True when the helper answered. */
export async function pingServer(): Promise<boolean> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(CHECK_URL, { cache: 'no-store', signal: ctl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/** Check now and update the shared state (two failures in a row = stopped). */
export async function checkServer(): Promise<boolean> {
  const ok = await pingServer();
  if (ok) {
    fails = 0;
    setDown(false);
  } else {
    fails++;
    if (fails >= FAILS_FOR_DOWN) setDown(true);
  }
  return ok;
}

let timer: number | null = null;
let users = 0;

/** Starts the regular checks (once for the whole app). Returns a function that stops them. */
export function startServerChecks(): () => void {
  users++;
  if (timer === null) {
    timer = window.setInterval(() => void checkServer(), EVERY_MS);
    void checkServer();
  }
  return () => {
    users--;
    if (users <= 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
      users = 0;
    }
  };
}

export function useServerDown(): boolean {
  return useSyncExternalStore(onServerChange, isServerDown, () => false);
}
