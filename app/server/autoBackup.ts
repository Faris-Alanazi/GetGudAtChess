// The app's own copies of everything that is saved. While the app runs it makes one a day by itself, so a broken file,
// a wrong click or a bad update never costs more than a day. They stand in app/local-backups, beside local-data, each
// one file: the same text as "Save a backup", squeezed (.json.gz).
//
// Kept: the last 7 days that have one, then one for each of the 4 weeks before. Nothing changed since the last copy: no
// new one. Going back to a copy first makes a copy of today, so that can be undone too. The worldwide numbers are not in it:
// they are Lichess's, and the app asks for them again when it needs them.
//
//   GET    /api/backups           { list }
//   POST   /api/backups/restore   { id } -> { records }
//   DELETE /api/backups           every copy goes ("Delete everything", when he asks for the copies too)
import { createWriteStream, promises as fs } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createGzip, gunzip } from 'node:zlib';
import type { Plugin } from 'vite';
import { KEPT_ANSWERS, clearCollection, importAll, isValidCollection, listCollections } from './fileStore.js';
import { refuseForeign } from './guard.js';

/** 'auto' the copy of a day; 'before' what was there when he went back to an older copy. */
export type BackupKind = 'auto' | 'before';
export interface Backup {
  /** The file's name. */
  id: string;
  at: number;
  kind: BackupKind;
  records: number;
  bytes: number;
}

const DAYS = 7;
const WEEKS = 4;
const BEFORE = 3;
const HOUR = 3_600_000;
/** auto-20261222-234005-5042.json.gz: the time (local) and how many records are inside. */
const NAME = /^(auto|before)-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(\d+)\.json\.gz$/;

const two = (n: number) => String(n).padStart(2, '0');
function nameOf(kind: BackupKind, at: number, records: number): string {
  const d = new Date(at);
  return `${kind}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-${records}.json.gz`;
}

// ---------------- when, and which stay ----------------

const dayOf = (t: number) => new Date(t).toDateString();
/** The Monday of its week, as a day. */
function weekOf(t: number): string {
  const d = new Date(t);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toDateString();
}

/** Is it time for the copy of the day? `changedAt`: when anything was last saved (0: nothing is saved). */
export function isDue(list: Backup[], changedAt: number, now: number): boolean {
  if (!changedAt) return false;
  const last = Math.max(0, ...list.filter((b) => b.kind === 'auto').map((b) => b.at));
  return !last || (dayOf(last) !== dayOf(now) && now - last > 6 * HOUR && changedAt > last);
}

/** The copies that are not needed any more. */
export function toDelete(list: Backup[]): Backup[] {
  const newest = [...list].sort((a, b) => b.at - a.at);
  const keep = new Set<Backup>();
  const firstOf = (of: Backup[], key: (t: number) => string) => {
    const seen = new Set<string>();
    return of.filter((b) => !seen.has(key(b.at)) && !!seen.add(key(b.at)));
  };
  const days = firstOf(newest.filter((b) => b.kind === 'auto'), dayOf);
  const daily = days.slice(0, DAYS);
  for (const b of daily) keep.add(b);
  // a week that still has a daily copy waits: its Sunday is the one that stays in the end
  const older = days.slice(DAYS).filter((b) => weekOf(b.at) !== weekOf(daily[DAYS - 1].at));
  for (const b of firstOf(older, weekOf).slice(0, WEEKS)) keep.add(b);
  for (const b of newest.filter((x) => x.kind === 'before').slice(0, BEFORE)) keep.add(b);
  // If most of the data went missing one day, the daily copies would slowly push the last full one out. It stays.
  const most = Math.max(0, ...list.map((b) => b.records));
  const full = newest.find((b) => b.records >= most * 0.8);
  if (full) keep.add(full);
  return list.filter((b) => !keep.has(b));
}

// ---------------- the files ----------------

export async function listBackups(dir: string): Promise<Backup[]> {
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const out: Backup[] = [];
  for (const id of names) {
    const m = NAME.exec(id);
    if (!m) continue;
    const st = await fs.stat(path.join(dir, id)).catch(() => null);
    if (!st) continue;
    const [y, mo, d, h, mi, s] = m.slice(2, 8).map(Number);
    out.push({ id, kind: m[1] as BackupKind, at: new Date(y, mo - 1, d, h, mi, s).getTime(), records: Number(m[8]), bytes: st.size });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** The kinds of records that are his. */
const his = async (dataDir: string) => (await listCollections(dataDir)).filter((c) => !KEPT_ANSWERS.has(c)).sort();

/** When anything was last saved, 0 when nothing is. */
export async function newestChange(dataDir: string): Promise<number> {
  let last = 0;
  for (const c of await his(dataDir)) {
    const dir = path.join(dataDir, c);
    const names = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.json'));
    for (let i = 0; i < names.length; i += 64) {
      const times = await Promise.all(names.slice(i, i + 64).map((n) => fs.stat(path.join(dir, n)).then((s) => s.mtimeMs, () => 0)));
      last = Math.max(last, ...times);
    }
  }
  return last;
}

/** A record's text as it stands on disk, or null for a file that cannot be read (left out, like everywhere else). */
async function recordText(file: string): Promise<string | null> {
  try {
    const text = await fs.readFile(file, 'utf8');
    const r = JSON.parse(text) as { id?: unknown } | null;
    return r && typeof r.id === 'string' && r.id ? text.trim() : null;
  } catch {
    return null;
  }
}

/** Everything that is saved as one text, in small pieces, so the app keeps answering while it is written. */
async function* everything(dataDir: string, now: number, count: { records: number }): AsyncGenerator<string> {
  yield `{"app":"chess-coach","version":1,"exportedAt":${now},"collections":{`;
  let nextCollection = '';
  for (const c of await his(dataDir)) {
    yield `${nextCollection}${JSON.stringify(c)}:[`;
    nextCollection = ',';
    const dir = path.join(dataDir, c);
    const names = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.json')).sort();
    let next = '';
    for (let i = 0; i < names.length; i += 32) {
      const texts = (await Promise.all(names.slice(i, i + 32).map((n) => recordText(path.join(dir, n))))).filter((t) => t !== null);
      if (!texts.length) continue;
      count.records += texts.length;
      yield next + texts.join(',');
      next = ',';
    }
    yield ']';
  }
  yield '}}';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Makes a copy now. Null when nothing is saved: an empty copy helps nobody. */
export async function writeBackup(dataDir: string, dir: string, kind: BackupKind, now: number): Promise<Backup | null> {
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `${kind}-${process.pid}-${now}.tmp`);
  const count = { records: 0 };
  try {
    await pipeline(Readable.from(everything(dataDir, now, count)), createGzip(), createWriteStream(tmp));
    if (!count.records) return null;
    const id = nameOf(kind, now, count.records);
    // OneDrive or a virus check can hold a new file for a moment
    for (let i = 0; ; i++) {
      try {
        await fs.rename(tmp, path.join(dir, id));
        break;
      } catch (e) {
        if (i >= 8) throw e;
        await sleep(50 * (i + 1));
      }
    }
    return (await listBackups(dir)).find((b) => b.id === id) ?? null;
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

const unzip = promisify(gunzip);

/** Goes back to a copy: afterwards everything is exactly as it was then. What is there now becomes a copy first. */
export async function restoreBackup(dataDir: string, dir: string, id: string, now: number): Promise<{ records: number }> {
  if (!(await listBackups(dir)).some((b) => b.id === id)) throw new Error('That copy is not there any more.');
  // read and checked as a whole before anything is touched
  let data: { collections: Record<string, { id?: unknown }[]> };
  try {
    data = JSON.parse((await unzip(await fs.readFile(path.join(dir, id)))).toString('utf8')) as typeof data;
    const whole = Object.entries(data.collections).every(([c, list]) => isValidCollection(c) && Array.isArray(list) && list.every((r) => !!r && typeof r.id === 'string' && !!r.id));
    if (!whole) throw new Error('not whole');
  } catch {
    throw new Error('That copy is damaged. Nothing was changed. Try another one.');
  }
  await writeBackup(dataDir, dir, 'before', now);
  for (const c of await his(dataDir)) if (!(c in data.collections)) await clearCollection(dataDir, c);
  return importAll(dataDir, data);
}

/** Deletes every copy; answers how many there were. */
export async function deleteBackups(dir: string): Promise<number> {
  const list = await listBackups(dir);
  for (const b of list) await fs.rm(path.join(dir, b.id), { force: true });
  return list.length;
}

/** What the app does now and then by itself: the copy of the day if it is due, and tidying up. */
export async function runOnce(dataDir: string, dir: string, now: number): Promise<Backup | null> {
  const list = await listBackups(dir);
  if (!isDue(list, await newestChange(dataDir), now)) return null;
  // what a crash left behind half written
  for (const n of await fs.readdir(dir).catch(() => [] as string[])) if (n.endsWith('.tmp')) await fs.rm(path.join(dir, n), { force: true });
  const made = await writeBackup(dataDir, dir, 'auto', now);
  for (const b of toDelete(await listBackups(dir))) await fs.rm(path.join(dir, b.id), { force: true });
  return made;
}

// ---------------- the plugin ----------------

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
async function readId(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const id = (JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { id?: unknown }).id;
  return typeof id === 'string' ? id : '';
}

export function autoBackup(): Plugin {
  return {
    name: 'chess-coach-auto-backup',
    apply: 'serve',
    configureServer(server) {
      const dataDir = path.join(server.config.root, 'local-data');
      const dir = path.join(server.config.root, 'local-backups');
      /** One thing at a time: a copy, going back, deleting. */
      let last: Promise<unknown> = Promise.resolve();
      const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
        const p = last.then(job, job);
        last = p.catch(() => {});
        return p;
      };
      server.httpServer?.once('listening', () => {
        const look = () => void inTurn(() => runOnce(dataDir, dir, Date.now())).catch((e: unknown) => {
          server.config.logger.error(`[backup] ${e instanceof Error ? e.message : String(e)}`);
        });
        setTimeout(look, 90_000).unref(); // not while the app is opening
        setInterval(look, HOUR).unref();
      });
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url !== '/api/backups' && url !== '/api/backups/restore') return next();
        if (refuseForeign(req, res)) return;
        const answer = async () => {
          if (url === '/api/backups' && req.method === 'GET') return send(res, 200, { list: await listBackups(dir) });
          if (url === '/api/backups' && req.method === 'DELETE') return send(res, 200, { deleted: await inTurn(() => deleteBackups(dir)) });
          if (url === '/api/backups/restore' && req.method === 'POST') {
            const id = await readId(req);
            return send(res, 200, await inTurn(() => restoreBackup(dataDir, dir, id, Date.now())));
          }
          return send(res, 404, { error: 'Not found' });
        };
        answer().catch((e: unknown) => send(res, 500, { error: e instanceof Error ? e.message : String(e) }));
      });
    },
  };
}
