import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  fileNameFor, readCollection, writeRecord, writeMany, removeRecord, clearCollection,
  exportAll, importAll, readLocalArchives, isValidCollection, clearAll, listCollections, recordExists,
} from './fileStore';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'chess-coach-store-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('file store', () => {
  it('reads an empty collection as an empty list', async () => {
    expect(await readCollection(root, 'games')).toEqual([]);
  });

  it('saves one record and reads it back, and overwrites by id', async () => {
    await writeRecord(root, 'games', { id: 'abc-1', n: 1 });
    expect(await readCollection(root, 'games')).toEqual([{ id: 'abc-1', n: 1 }]);
    await writeRecord(root, 'games', { id: 'abc-1', n: 2 });
    expect(await readCollection(root, 'games')).toEqual([{ id: 'abc-1', n: 2 }]);
  });

  it('saves many, deletes one, clears all', async () => {
    await writeMany(root, 'drills', [{ id: 'g:1' }, { id: 'g:2' }, { id: 'g:3' }]);
    expect((await readCollection<{ id: string }>(root, 'drills')).map((r) => r.id).sort()).toEqual(['g:1', 'g:2', 'g:3']);
    await removeRecord(root, 'drills', 'g:2');
    expect((await readCollection<{ id: string }>(root, 'drills')).map((r) => r.id).sort()).toEqual(['g:1', 'g:3']);
    await clearCollection(root, 'drills');
    expect(await readCollection(root, 'drills')).toEqual([]);
  });

  it('keeps ids with odd characters safe and distinct', async () => {
    const ids = ['a/b', '..', '../../evil', 'CON', 'con', 'nul', 'Abc', 'abc', 'x:y*?<>|"\\', 'space here', 'ü-日本'];
    const names = ids.map(fileNameFor);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(ids.length);
    for (const n of names) expect(n).toMatch(/^[a-z0-9_~-]+\.json$/);
    await writeMany(root, 'kv', ids.map((id) => ({ id })));
    expect((await readCollection<{ id: string }>(root, 'kv')).map((r) => r.id).sort()).toEqual([...ids].sort());
    // nothing escaped the collection folder
    expect((await fs.readdir(root)).sort()).toEqual(['kv']);
  });

  it('rejects bad collection names and records without an id', async () => {
    expect(isValidCollection('../x')).toBe(false);
    await expect(writeRecord(root, '../x', { id: 'a' })).rejects.toThrow();
    await expect(writeRecord(root, 'games', { nope: 1 })).rejects.toThrow();
  });

  it('exports and imports everything', async () => {
    await writeMany(root, 'games', [{ id: 'g1' }, { id: 'g2' }]);
    await writeRecord(root, 'kv', { id: 'settings', username: 'me' });
    const dump = await exportAll(root);
    await clearCollection(root, 'games');
    await writeRecord(root, 'games', { id: 'stray' });
    const res = await importAll(root, JSON.parse(JSON.stringify(dump)));
    expect(res.records).toBe(3);
    expect((await readCollection<{ id: string }>(root, 'games')).map((r) => r.id).sort()).toEqual(['g1', 'g2']);
  });

  it('leaves no temporary files behind', async () => {
    await writeMany(root, 'games', Array.from({ length: 40 }, (_, i) => ({ id: `g${i}` })));
    const files = await fs.readdir(path.join(root, 'games'));
    expect(files.filter((f) => f.endsWith('.tmp'))).toEqual([]);
    expect(files.length).toBe(40);
  });

  it('deletes every kind of saved record at once, also the kinds only the coach writes', async () => {
    await writeMany(root, 'games', [{ id: 'g1' }, { id: 'g2' }]);
    await writeRecord(root, 'coach_sessions', { id: 's1' });
    await writeRecord(root, 'coach_notes', { id: 'n1' });
    await writeRecord(root, 'a_kind_added_later', { id: 'x' });
    expect(await clearAll(root)).toEqual({ collections: 4 });
    expect(await listCollections(root)).toEqual([]);
    expect(await readCollection(root, 'coach_sessions')).toEqual([]);
    // an empty data folder is fine too
    expect(await clearAll(root)).toEqual({ collections: 0 });
  });

  it('tells whether one record is still saved', async () => {
    await writeRecord(root, 'games', { id: 'g:1' });
    expect(await recordExists(root, 'games', 'g:1')).toBe(true);
    expect(await recordExists(root, 'games', 'g:2')).toBe(false);
    await clearAll(root);
    expect(await recordExists(root, 'games', 'g:1')).toBe(false);
  });

  it('reads local archives, or nothing when the folder is missing', async () => {
    expect(await readLocalArchives(path.join(root, 'missing'))).toEqual({ games: [] });
    await fs.mkdir(path.join(root, 'cc', 'archives'), { recursive: true });
    await fs.writeFile(path.join(root, 'cc', 'archives', 'games_2024-01.json'), JSON.stringify({ games: [{ uuid: 'x' }] }));
    expect(await readLocalArchives(path.join(root, 'cc'))).toEqual({ games: [{ uuid: 'x' }] });
  });
});

describe('a backup and the kept answers of the worldwide games', () => {
  const tmp = () => fs.mkdtemp(path.join(root, 'x-'));
  /** As server/explorer/explorer.ts keeps them: no id, a file name of its own. */
  const keep = async (root: string, name: string) => {
    await fs.mkdir(path.join(root, 'explorer'), { recursive: true });
    await fs.writeFile(path.join(root, 'explorer', `${name}.json`), JSON.stringify({ at: 1, key: name, answer: { moves: [] } }));
  };
  const kept = async (root: string) => (await fs.readdir(path.join(root, 'explorer'))).sort();

  it('a backup goes back whole: games, settings and everything after them in the alphabet', async () => {
    const from = await tmp();
    await writeRecord(from, 'analyses', { id: 'g1', n: 1 });
    await writeRecord(from, 'games', { id: 'g1' });
    await writeRecord(from, 'kv', { id: 'settings' });
    await keep(from, 'aaaa');
    const file = JSON.parse(JSON.stringify(await exportAll(from))) as { collections: Record<string, unknown[]> };
    expect(Object.keys(file.collections).sort()).toEqual(['analyses', 'games', 'kv']); // they can be asked again
    const to = await tmp();
    await keep(to, 'bbbb');
    expect(await importAll(to, file)).toEqual({ records: 3 });
    expect(await readCollection(to, 'games')).toHaveLength(1);
    expect(await readCollection(to, 'kv')).toHaveLength(1);
    expect(await kept(to)).toEqual(['bbbb.json']); // and those that are there stay
  });

  it('a backup saved by an older version, with those answers inside, goes back too', async () => {
    const to = await tmp();
    await keep(to, 'bbbb');
    const old = { app: 'chess-coach', version: 1, exportedAt: 1, collections: { analyses: [{ id: 'g1' }], explorer: [{ at: 1, key: 'x', answer: {} }], games: [{ id: 'g1' }], kv: [{ id: 'settings' }] } };
    expect(await importAll(to, old)).toEqual({ records: 3 });
    expect(await readCollection(to, 'kv')).toHaveLength(1);
    expect(await kept(to)).toEqual(['bbbb.json']);
  });

  it('one bad record is left out, and a file that is no backup changes nothing', async () => {
    const to = await tmp();
    await writeRecord(to, 'games', { id: 'mine' });
    await expect(importAll(to, { collections: { games: 'x' } })).rejects.toThrow(/not a GetGudAtChess backup/);
    await expect(importAll(to, [1, 2])).rejects.toThrow(/not a GetGudAtChess backup/);
    expect(await readCollection(to, 'games')).toEqual([{ id: 'mine' }]);
    expect(await importAll(to, { collections: { games: [{ id: 'a' }, { noId: 1 }, null] } })).toEqual({ records: 1 });
    expect(await readCollection(to, 'games')).toEqual([{ id: 'a' }]);
  });
});
