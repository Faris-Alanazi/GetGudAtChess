// Paused games (src/ui/play/paused.ts) live in the file store like every other record: on disk, so they survive closing
// the browser and restarting the app; in Settings' backup and restore; and gone after "Delete everything".
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clearAll, exportAll, importAll, readCollection, writeRecord } from './fileStore';
import { PAUSED_COLLECTION } from '../src/ui/play/paused';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'chess-coach-paused-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const game = { id: 'play-1766224800000', mode: 'normal', moves: [{ san: 'e4', uci: 'e2e4', clock: 300 }], clocks: { white: 297_000, black: 300_000 } };

describe('paused games on disk', () => {
  it('are a collection the file store accepts, read back after a restart (a fresh read of the folder)', async () => {
    await writeRecord(root, PAUSED_COLLECTION, game);
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([game]);
  });

  it('are in the backup, and come back from it', async () => {
    await writeRecord(root, PAUSED_COLLECTION, game);
    const backup = await exportAll(root);
    expect(backup.collections[PAUSED_COLLECTION]).toEqual([game]);
    await clearAll(root);
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([]);
    await importAll(root, backup);
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([game]);
  });

  it('are removed by "Delete everything"', async () => {
    await writeRecord(root, PAUSED_COLLECTION, game);
    await writeRecord(root, 'games', { id: 'g1' });
    await clearAll(root);
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([]);
  });
});

// Found in a review: two saves of the same game can reach the app's server out of order (the
// save made when the page closes goes out at once). The newer one must stay on disk.
describe('an older save arriving late is ignored', () => {
  const at = (rev: number, moves: number) => ({ ...game, rev, moves: game.moves.concat(Array(moves - 1).fill(game.moves[0])) });

  it('the newer save first, the older second: the file keeps the newer', async () => {
    await writeRecord(root, PAUSED_COLLECTION, at(2000, 3));
    await writeRecord(root, PAUSED_COLLECTION, at(1000, 2));
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([at(2000, 3)]);
  });

  it('both at the same moment: the file keeps the newer, whatever the order they finish in', async () => {
    await Promise.all([writeRecord(root, PAUSED_COLLECTION, at(2000, 3)), writeRecord(root, PAUSED_COLLECTION, at(1000, 2))]);
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([at(2000, 3)]);
  });

  it('a newer save replaces an older one as before', async () => {
    await writeRecord(root, PAUSED_COLLECTION, at(1000, 2));
    await writeRecord(root, PAUSED_COLLECTION, at(2000, 3));
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([at(2000, 3)]);
  });

  it('records without a number are written as always (the last one wins)', async () => {
    await writeRecord(root, 'games', { id: 'g1', n: 2 });
    await writeRecord(root, 'games', { id: 'g1', n: 1 });
    expect(await readCollection(root, 'games')).toEqual([{ id: 'g1', n: 1 }]);
  });
});

// Review G2: a removed paused game leaves a marker with the highest number, so a late save cannot bring it back.
describe('a removed game\'s marker', () => {
  it('is never replaced by a save that arrives after it', async () => {
    const marker = { id: game.id, rev: Number.MAX_SAFE_INTEGER, gone: true };
    await writeRecord(root, PAUSED_COLLECTION, { ...game, rev: 1000 });
    await writeRecord(root, PAUSED_COLLECTION, marker);
    await writeRecord(root, PAUSED_COLLECTION, { ...game, rev: Date.now() });
    expect(await readCollection(root, PAUSED_COLLECTION)).toEqual([marker]);
  });
});
