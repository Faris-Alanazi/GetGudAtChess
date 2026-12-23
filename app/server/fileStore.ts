// Saves the app's data as JSON files in app/local-data/<collection>/<id>.json.
// Runs inside the Vite dev server as a plugin. Every write goes to a temporary
// file first and is then renamed into place, so a crash never leaves half a file.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { refuseForeign } from './guard.js';

const COLLECTION_RE = /^[a-z0-9_-]{1,40}$/i;

export function isValidCollection(c: string): boolean {
  return COLLECTION_RE.test(c);
}

/** Turns any id into a safe, unique file name (Windows is case-insensitive, so capitals are escaped too). */
export function fileNameFor(id: string): string {
  let out = '';
  for (const ch of id) {
    if (/[a-z0-9_-]/.test(ch)) out += ch;
    else out += `~${ch.codePointAt(0)!.toString(16)}~`;
  }
  if (out.length > 180) out = out.slice(0, 120) + '~h' + hash(id) + '~';
  // Windows reserves a few device names (con, nul, com1...) even with an extension.
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(out)) out = '~_' + out;
  return out + '.json';
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function collectionDir(root: string, c: string): string {
  if (!isValidCollection(c)) throw new HttpError(400, `Bad collection name: ${c}`);
  return path.join(root, c);
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let tmpCounter = 0;

async function writeAtomic(file: string, text: string): Promise<void> {
  const tmp = `${file}.${process.pid}.${Date.now()}.${tmpCounter++}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  // On Windows (and in OneDrive folders) a rename can briefly fail while another
  // process holds the file open, so try a few times before giving up.
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (e) {
      if (attempt >= 8) {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw e;
      }
      await sleep(25 * (attempt + 1));
    }
  }
}

export async function readCollection<T = unknown>(root: string, c: string): Promise<T[]> {
  const dir = collectionDir(root, c);
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const files = names.filter((n) => n.endsWith('.json'));
  const out: T[] = [];
  // Read in small batches so thousands of files do not open at once.
  for (let i = 0; i < files.length; i += 64) {
    const batch = await Promise.all(
      files.slice(i, i + 64).map(async (n) => {
        try {
          return JSON.parse(await fs.readFile(path.join(dir, n), 'utf8')) as T;
        } catch {
          return undefined; // an unreadable file is skipped, never fatal
        }
      }),
    );
    for (const r of batch) if (r !== undefined) out.push(r);
  }
  return out;
}

function checkRecord(v: unknown): { id: string } {
  if (!v || typeof v !== 'object' || typeof (v as { id?: unknown }).id !== 'string' || !(v as { id: string }).id) {
    throw new HttpError(400, 'Each record needs a text id');
  }
  return v as { id: string };
}

/** The write under way per file: writes of one record go one at a time, in the order they arrived. */
const fileLocks = new Map<string, Promise<void>>();

/**
 * Saves one record. A record that carries a number (`rev`, today only paused games) is not written when the copy on
 * disk has a higher one: an older save that arrives late (the page sent its leaving save at once while an earlier one
 * was still on its way) never replaces a newer one.
 */
export async function writeRecord(root: string, c: string, record: unknown): Promise<void> {
  const r = checkRecord(record);
  const dir = collectionDir(root, c);
  const file = path.join(dir, fileNameFor(r.id));
  const run = (fileLocks.get(file) ?? Promise.resolve()).then(async () => {
    const rev = (r as { rev?: unknown }).rev;
    if (typeof rev === 'number') {
      try {
        const old = JSON.parse(await fs.readFile(file, 'utf8')) as { rev?: unknown };
        if (typeof old.rev === 'number' && old.rev > rev) return; // an older save arriving late: ignored
      } catch {
        /* no copy on disk yet (or an unreadable one): write */
      }
    }
    await fs.mkdir(dir, { recursive: true });
    await writeAtomic(file, JSON.stringify(r));
  });
  const tail = run.catch(() => {});
  fileLocks.set(file, tail);
  void tail.then(() => {
    if (fileLocks.get(file) === tail) fileLocks.delete(file);
  });
  return run;
}

export async function writeMany(root: string, c: string, records: unknown[]): Promise<void> {
  if (!Array.isArray(records)) throw new HttpError(400, 'Expected a list of records');
  const checked = records.map(checkRecord);
  const dir = collectionDir(root, c);
  await fs.mkdir(dir, { recursive: true });
  for (let i = 0; i < checked.length; i += 32) {
    await Promise.all(
      checked.slice(i, i + 32).map((r) => writeAtomic(path.join(dir, fileNameFor(r.id)), JSON.stringify(r))),
    );
  }
}

export async function removeRecord(root: string, c: string, id: string): Promise<void> {
  await fs.rm(path.join(collectionDir(root, c), fileNameFor(id)), { force: true });
}

export async function clearCollection(root: string, c: string): Promise<void> {
  await fs.rm(collectionDir(root, c), { recursive: true, force: true });
}

/** True when the record is saved right now. */
export async function recordExists(root: string, c: string, id: string): Promise<boolean> {
  try {
    await fs.access(path.join(collectionDir(root, c), fileNameFor(id)));
    return true;
  } catch {
    return false;
  }
}

/** "Delete everything": removes every kind of saved record, also kinds this file has never heard of. */
export async function clearAll(root: string): Promise<{ collections: number }> {
  const all = await listCollections(root);
  for (const c of all) await clearCollection(root, c);
  return { collections: all.length };
}

export async function listCollections(root: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory() && isValidCollection(e.name)).map((e) => e.name);
  } catch {
    return [];
  }
}

export interface ExportFile {
  app: 'chess-coach';
  version: 1;
  exportedAt: number;
  collections: Record<string, unknown[]>;
}

/**
 * Kept answers of others (Lichess's numbers for the worldwide games, server/explorer): not his data, and they can be
 * asked again. They have no id, so they are no part of a backup, and going back to one leaves them where they are.
 */
export const KEPT_ANSWERS = new Set(['explorer']);

export async function exportAll(root: string): Promise<ExportFile> {
  const collections: Record<string, unknown[]> = {};
  for (const c of await listCollections(root)) if (!KEPT_ANSWERS.has(c)) collections[c] = await readCollection(root, c);
  return { app: 'chess-coach', version: 1, exportedAt: Date.now(), collections };
}

const isRecord = (v: unknown): v is { id: string } => !!v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string' && !!(v as { id: string }).id;

/**
 * Replaces every collection found in the file. Collections not in the file are left alone. The whole file is looked at
 * before anything is touched: one odd record must never stop it half-way, with some kinds replaced and others not.
 */
export async function importAll(root: string, data: unknown): Promise<{ records: number }> {
  const cols = (data as Partial<ExportFile> | null)?.collections;
  const lists = cols && typeof cols === 'object'
    ? Object.entries(cols)
      .filter((e): e is [string, unknown[]] => isValidCollection(e[0]) && !KEPT_ANSWERS.has(e[0]) && Array.isArray(e[1]))
      .map(([c, list]) => [c, list.filter(isRecord)] as const)
    : [];
  if (!lists.length) throw new HttpError(400, 'This file is not a GetGudAtChess backup');
  let records = 0;
  for (const [c, list] of lists) {
    await clearCollection(root, c);
    await writeMany(root, c, list);
    records += list.length;
  }
  return { records };
}

export async function readLocalArchives(chesscomDir: string): Promise<{ games: unknown[] }> {
  const dir = path.join(chesscomDir, 'archives');
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith('.json')).sort();
  } catch {
    return { games: [] };
  }
  const games: unknown[] = [];
  for (const n of names) {
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(dir, n), 'utf8')) as { games?: unknown[] };
      if (Array.isArray(parsed.games)) games.push(...parsed.games);
    } catch {
      // skip a broken month file
    }
  }
  return { games };
}

export async function readLocalProfile(chesscomDir: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(path.join(chesscomDir, 'profile.json'), 'utf8'));
  } catch {
    return {};
  }
}

// ---------------- HTTP plumbing ----------------

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'The body is not valid JSON');
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export interface FileStoreOptions {
  /** Where app data is saved. Default: <app>/local-data */
  dataDir?: string;
  /** The read-only chess.com download folder. Default: <repo>/data/chesscom */
  chesscomDir?: string;
}

export function fileStore(opts: FileStoreOptions = {}): Plugin {
  // Both folders are worked out from the Vite root (the app folder) when the server starts.
  let root = opts.dataDir ?? path.resolve('local-data');
  let chesscomDir = opts.chesscomDir ?? path.resolve('..', 'data', 'chesscom');

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
    if (parts[0] !== 'api') return false;
    const method = req.method ?? 'GET';

    if (parts[1] === 'local-archives' && method === 'GET') return send(res, 200, await readLocalArchives(chesscomDir)), true;
    if (parts[1] === 'local-profile' && method === 'GET') return send(res, 200, await readLocalProfile(chesscomDir)), true;
    if (parts[1] === 'export' && method === 'GET') return send(res, 200, await exportAll(root)), true;
    if (parts[1] === 'import' && method === 'POST') return send(res, 200, await importAll(root, await readBody(req))), true;

    if (parts[1] === 'db' && parts.length === 2 && method === 'DELETE') return send(res, 200, await clearAll(root)), true;

    if (parts[1] === 'db' && parts[2]) {
      const c = parts[2];
      const id = parts[3];
      if (parts.length === 3 && method === 'GET') return send(res, 200, await readCollection(root, c)), true;
      if (parts.length === 3 && method === 'DELETE') return await clearCollection(root, c), send(res, 200, { ok: true }), true;
      if (parts.length === 4 && id === 'bulk' && method === 'POST') {
        const body = await readBody(req);
        await writeMany(root, c, body as unknown[]);
        return send(res, 200, { ok: true, saved: (body as unknown[]).length }), true;
      }
      if (parts.length === 4 && method === 'PUT') {
        const body = checkRecord(await readBody(req));
        if (body.id !== id) throw new HttpError(400, 'The id in the address and in the record differ');
        await writeRecord(root, c, body);
        return send(res, 200, { ok: true }), true;
      }
      if (parts.length === 4 && method === 'DELETE') return await removeRecord(root, c, id), send(res, 200, { ok: true }), true;
    }
    send(res, 404, { error: 'Not found' });
    return true;
  }

  return {
    name: 'chess-coach-file-store',
    configureServer(server) {
      const appRoot = server.config.root;
      root = opts.dataDir ?? path.join(appRoot, 'local-data');
      chesscomDir = opts.chesscomDir ?? path.join(appRoot, '..', 'data', 'chesscom');
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        // other websites open in the same browser must not read, change or delete the data
        if (refuseForeign(req, res)) return;
        handle(req, res).then(
          (done) => {
            if (!done) next();
          },
          (e: unknown) => {
            const status = e instanceof HttpError ? e.status : 500;
            send(res, status, { error: e instanceof Error ? e.message : String(e) });
          },
        );
      });
    },
  };
}
