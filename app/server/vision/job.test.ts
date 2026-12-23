import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The engine is replaced by a stand-in: these tests are about what the job saves, not about chess.
const hooks = vi.hoisted(() => ({ onCheck: async () => {}, onAnalyse: async () => {} }));
vi.mock('../coach/nodeEngine', () => ({
  newEngine: () => ({ analyse: async () => { await hooks.onAnalyse(); return []; }, close: () => {} }),
}));
vi.mock('./verify', () => ({
  CHECK_NODES: 1,
  checkDanger: async () => { await hooks.onCheck(); return { status: 'ok', pieces: [] }; },
}));

import { setDataDir } from '../coach/data';
import { clearAll, listCollections, readCollection, writeRecord } from '../fileStore';
import { scan, startVisionJob } from './job';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

let root: string;
const ids = async (c: string) => (await readCollection<{ id: string }>(root, c)).map((r) => r.id).sort();

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'chess-coach-job-'));
  setDataDir(root);
  hooks.onCheck = async () => {};
  hooks.onAnalyse = async () => {};
  for (const [id, playedAt] of [['g1', 2], ['g2', 1]] as const) {
    await writeRecord(root, 'games', { id, playedAt });
    await writeRecord(root, 'analyses', {
      id, gameId: id,
      moves: [{ ply: 1, fenBefore: START, uci: 'e2e4' }, { ply: 2, fenBefore: AFTER_E4, uci: 'e7e5' }],
    });
  }
  await writeRecord(root, 'drills', { id: 'd1', fen: START, playedSan: 'e4', acceptedUci: ['e2e4'] });
  // the job's own timers never fire in a test: scan() is called by hand
  vi.useFakeTimers();
  startVisionJob(root);
  vi.useRealTimers();
});

afterEach(async () => {
  setDataDir(null);
  await fs.rm(root, { recursive: true, force: true });
});

describe('the background second check', () => {
  it('checks every analysed game and every mistake position', async () => {
    await scan();
    expect(await ids('vision_checks')).toEqual(['g1', 'g2']);
    expect(await ids('drill_checks')).toEqual(['d1']);
  });

  it('spends no engine time on a retired mistake position', async () => {
    await writeRecord(root, 'drills', { id: 'd2', fen: START, playedSan: 'e4', acceptedUci: ['e2e4'], retired: true });
    await scan();
    expect(await ids('drill_checks')).toEqual(['d1']);
  });

  it('saves nothing for games that were deleted while it worked ("Delete everything")', async () => {
    let wiped = false;
    hooks.onCheck = async () => {
      if (wiped) return;
      wiped = true;
      await clearAll(root);
    };
    await scan();
    expect(wiped).toBe(true);
    expect(await listCollections(root)).toEqual([]);
  });

  it('saves nothing for a mistake position that was deleted while it worked', async () => {
    let wiped = false;
    hooks.onAnalyse = async () => {
      if (wiped) return;
      wiped = true;
      await clearAll(root);
    };
    await scan();
    expect(wiped).toBe(true);
    expect(await listCollections(root)).toEqual([]);
  });
});
