// Reads the user's keys from app/.env.local on the server only.
// The values are never logged, never sent to the browser and never written anywhere else.
// They leave this process only as auth headers to api.anthropic.com, api.elevenlabs.io and (the Lichess key, for
// the worldwide move numbers: server/explorer/explorer.ts) explorer.lichess.ovh.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type KeyName = 'ANTHROPIC_API_KEY' | 'ELEVENLABS_API_KEY' | 'LICHESS_TOKEN';
const KNOWN: ReadonlySet<string> = new Set<KeyName>(['ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY', 'LICHESS_TOKEN']);

let appRoot = process.cwd();
let cache: { mtime: number; values: Partial<Record<KeyName, string>> } | null = null;

/** Called by the plugin with the app folder (the Vite root). */
export function setAppRoot(root: string): void {
  if (root === appRoot) return;
  appRoot = root;
  cache = null;
}

export function getAppRoot(): string {
  return appRoot;
}

/** The keys file the server reads (and the one Settings writes a new key into). */
export function keysFile(): string {
  // A sandbox copy of the app reads the real app's keys file by its path; the keys are never copied.
  return process.env.CHESS_COACH_ENV_FILE || path.join(appRoot, '.env.local');
}

/** Forget what was read, so a key saved from Settings is used at once. */
export function forgetKeys(): void {
  cache = null;
}

function load(): Partial<Record<KeyName, string>> {
  const file = keysFile();
  let mtime = 0;
  try {
    mtime = statSync(file).mtimeMs;
  } catch {
    cache = { mtime: 0, values: {} };
    return cache.values;
  }
  if (cache && cache.mtime === mtime) return cache.values;
  const values: Partial<Record<KeyName, string>> = {};
  try {
    for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(raw);
      if (!m) continue;
      const name = m[1] as KeyName;
      if (!KNOWN.has(name)) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) values[name] = v;
    }
  } catch {
    // unreadable file: treat as no keys
  }
  cache = { mtime, values };
  return values;
}

/** The key itself. Only for building an auth header. */
export function getKey(name: KeyName): string | undefined {
  return load()[name];
}

export function hasKey(name: KeyName): boolean {
  return !!load()[name];
}
