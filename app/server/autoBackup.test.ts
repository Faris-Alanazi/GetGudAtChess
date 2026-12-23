// The app's own daily copies (server/autoBackup.ts): when one is made, which ones stay, and that going back gives
// exactly what was there.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Backup, deleteBackups, isDue, listBackups, newestChange, restoreBackup, runOnce, toDelete, writeBackup } from './autoBackup';
import { clearAll, importAll, listCollections, readCollection, writeRecord } from './fileStore';

const DAY = 86_400_000;
/** Midday, so a day more or less never lands on another date. */
const T0 = new Date(2026, 0, 5, 12, 0, 0).getTime();
const copy = (at: number, records = 100, kind: Backup['kind'] = 'auto'): Backup => ({ id: `${kind}-${at}`, at, kind, records, bytes: 1 });

describe('when a copy is due', () => {
  it('the first one as soon as anything is saved', () => {
    expect(isDue([], 0, T0)).toBe(false);
    expect(isDue([], T0 - DAY, T0)).toBe(true);
  });
  it('one a day, and only when something changed since the last one', () => {
    expect(isDue([copy(T0 - 3 * 3_600_000)], T0 - 1000, T0)).toBe(false);
    expect(isDue([copy(T0 - DAY)], T0 - 1000, T0)).toBe(true);
    expect(isDue([copy(T0 - DAY)], T0 - 2 * DAY, T0)).toBe(false);
  });
  it('not twice around midnight', () => {
    const late = new Date(2026, 0, 5, 23, 50).getTime();
    expect(isDue([copy(late)], late + 60_000, late + 20 * 60_000)).toBe(false);
  });
  it('a copy made before going back does not count as the copy of the day', () => {
    expect(isDue([copy(T0 - 3_600_000, 100, 'before')], T0 - 1000, T0)).toBe(true);
  });
});

describe('which copies stay', () => {
  /** A copy every day, tidied every day, as it really happens. */
  function live(days: number, records: (day: number) => number = () => 100): { list: Backup[]; now: number } {
    let list: Backup[] = [];
    let now = T0;
    for (let d = 0; d < days; d++) {
      now = T0 + d * DAY;
      list.push(copy(now, records(d)));
      const gone = new Set(toDelete(list).map((b) => b.id));
      list = list.filter((b) => !gone.has(b.id));
    }
    return { list: list.sort((a, b) => b.at - a.at), now };
  }

  it('the last seven days and one for each of the four weeks before', () => {
    for (const days of [120, 121, 122, 123, 124, 125, 126]) {
      const { list, now } = live(days); // every day of the week once
      const age = list.map((b) => Math.round((now - b.at) / DAY));
      expect(age.slice(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(age).toHaveLength(11);
      for (let i = 8; i < age.length; i++) expect(age[i] - age[i - 1]).toBe(7);
      expect(age.at(-1)).toBeGreaterThanOrEqual(28);
    }
  });

  it('days without the app do not use the copies up', () => {
    const list = [0, 1, 2, 60, 61, 62, 63].map((d) => copy(T0 + d * DAY));
    expect(toDelete(list)).toEqual([]);
  });

  it('only the last copy of a day', () => {
    const list = [copy(T0), copy(T0 + 3_600_000), copy(T0 + 7_200_000)];
    expect(toDelete(list).map((b) => b.at).sort()).toEqual([T0, T0 + 3_600_000]);
  });

  it('the last full copy stays when most of the data went missing', () => {
    // day 40: something wiped nearly everything, and he only noticed months later
    const { list } = live(200, (d) => (d < 40 ? 5000 + d : 60));
    expect(list.filter((b) => b.records >= 5000)).toHaveLength(1);
    expect(list.find((b) => b.records >= 5000)!.records).toBe(5039);
  });

  it('three of the copies made before going back', () => {
    const list = [1, 2, 3, 4, 5].map((d) => copy(T0 + d * DAY, 100, 'before'));
    expect(toDelete(list).map((b) => b.at).sort()).toEqual([T0 + DAY, T0 + 2 * DAY]);
  });
});

describe('making a copy and going back to it', () => {
  let base: string;
  let data: string;
  let copies: string;
  beforeEach(async () => {
    base = await fs.mkdtemp(path.join(os.tmpdir(), 'auto-backup-'));
    data = path.join(base, 'local-data');
    copies = path.join(base, 'local-backups');
  });
  afterEach(() => fs.rm(base, { recursive: true, force: true }));

  const games = [{ id: 'g1', text: 'Sälen "x"' }, { id: 'G1', n: 2 }, { id: 'https://a/b?c', n: 3 }];
  const fill = async () => {
    for (const g of games) await writeRecord(data, 'games', g);
    await writeRecord(data, 'kv', { id: 'settings', theme: 'dark' });
  };
  const all = async () => Object.fromEntries(await Promise.all((await listCollections(data)).map(async (c) => [c, (await readCollection<{ id: string }>(data, c)).sort((a, b) => (a.id < b.id ? -1 : 1))])));

  it('nothing saved yet: no copy', async () => {
    expect(await writeBackup(data, copies, 'auto', T0)).toBeNull();
    expect(await listBackups(copies)).toEqual([]);
  });

  it('writes a file that "Load a backup" can read too', async () => {
    await fill();
    const made = await writeBackup(data, copies, 'auto', T0);
    expect(made).toMatchObject({ kind: 'auto', at: T0, records: 4 });
    expect(await listBackups(copies)).toEqual([made]);
    const text = gunzipSync(await fs.readFile(path.join(copies, made!.id))).toString('utf8');
    const other = path.join(base, 'other');
    expect(await importAll(other, JSON.parse(text))).toEqual({ records: 4 });
    expect((await readCollection<{ id: string }>(other, 'games')).map((g) => g.id).sort()).toEqual(['G1', 'g1', 'https://a/b?c']);
  });

  it('the kept worldwide numbers are not his: not in the copy, and still there after going back', async () => {
    await fill();
    await fs.mkdir(path.join(data, 'explorer'));
    await fs.writeFile(path.join(data, 'explorer', 'aa.json'), '{"at":1,"key":"x","answer":{}}');
    const made = await writeBackup(data, copies, 'auto', T0);
    expect(made!.records).toBe(4);
    await restoreBackup(data, copies, made!.id, T0 + DAY);
    expect(await fs.readdir(path.join(data, 'explorer'))).toEqual(['aa.json']);
  });

  it('leaves out a broken file instead of failing', async () => {
    await fill();
    await fs.writeFile(path.join(data, 'games', 'broken.json'), '{"id":"x", "half');
    await fs.writeFile(path.join(data, 'games', 'empty.json'), '');
    expect(await writeBackup(data, copies, 'auto', T0)).toMatchObject({ records: 4 });
  });

  it('goes back to exactly what was there, and keeps a copy of today first', async () => {
    await fill();
    const before = await all();
    const old = await writeBackup(data, copies, 'auto', T0);
    await writeRecord(data, 'games', { id: 'g1', text: 'changed' });
    await writeRecord(data, 'games', { id: 'later', n: 9 });
    await writeRecord(data, 'new_kind', { id: 'z' });
    const changed = await all();
    expect(await restoreBackup(data, copies, old!.id, T0 + DAY)).toEqual({ records: 4 });
    expect(await all()).toEqual(before);
    const undo = (await listBackups(copies)).find((b) => b.kind === 'before')!;
    expect(undo.records).toBe(6);
    await restoreBackup(data, copies, undo.id, T0 + 2 * DAY);
    expect(await all()).toEqual(changed);
  });

  it('touches nothing when the copy is damaged or not one of ours', async () => {
    await fill();
    const before = await all();
    const made = await writeBackup(data, copies, 'auto', T0);
    const file = path.join(copies, made!.id);
    const whole = await fs.readFile(file);
    await fs.writeFile(file, whole.subarray(0, whole.length - 20)); // cut off, as after a full disk
    await expect(restoreBackup(data, copies, made!.id, T0 + DAY)).rejects.toThrow(/damaged/);
    await fs.writeFile(file, gzipSync(JSON.stringify({ app: 'chess-coach', collections: { games: [{ noId: 1 }] } })));
    await expect(restoreBackup(data, copies, made!.id, T0 + DAY)).rejects.toThrow(/damaged/);
    await expect(restoreBackup(data, copies, '../local-data/kv/settings.json', T0 + DAY)).rejects.toThrow(/not there/);
    expect(await all()).toEqual(before);
  });

  it('a run makes the copy of the day once and clears what a crash left behind', async () => {
    await fill();
    await fs.mkdir(copies, { recursive: true });
    await fs.writeFile(path.join(copies, 'auto-half.tmp'), 'x');
    const now = Date.now() + 5000; // the name keeps whole seconds: what was saved just now is older than the copy
    expect(await runOnce(data, copies, now)).toMatchObject({ kind: 'auto' });
    expect(await runOnce(data, copies, now + 60_000)).toBeNull();
    expect(await fs.readdir(copies)).toHaveLength(1);
    // the day after, nothing new was saved: no second copy of the same thing
    expect(await runOnce(data, copies, now + DAY)).toBeNull();
    await writeRecord(data, 'games', { id: 'g9' });
    await fs.utimes(path.join(data, 'games', 'g9.json'), new Date(now + DAY), new Date(now + DAY));
    expect(await runOnce(data, copies, now + DAY + 1000)).toMatchObject({ records: 5 });
    expect(await newestChange(data)).toBeGreaterThan(now);
  });

  it('"Delete everything" leaves the copies alone; they go only when he says so', async () => {
    await fill();
    const made = await writeBackup(data, copies, 'auto', T0);
    await clearAll(data);
    expect(await listBackups(copies)).toHaveLength(1);
    await restoreBackup(data, copies, made!.id, T0 + DAY);
    expect(await readCollection(data, 'games')).toHaveLength(3);
    expect(await deleteBackups(copies)).toBeGreaterThan(0);
    expect(await listBackups(copies)).toEqual([]);
  });
});
