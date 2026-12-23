import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WinCheck } from '../../src/trainer/winit';
import type { CoachEngine } from '../coach/nodeEngine';
import { setDataDir } from '../coach/data';
import { clearAll, readCollection, writeRecord } from '../fileStore';
import { checkWins } from './winJob';

let root: string;
const asked: string[] = [];
let answer: (fen: string) => number;
const engine = { analyse: async (fen: string) => { asked.push(fen); const win = answer(fen); return [{ uci: 'e2e4', san: 'e4', win, pv: ['e2e4'], depth: 20 }]; }, close: () => {} } as CoachEngine;
const saved = async () => (await readCollection<WinCheck>(root, 'win_checks')).sort((a, b) => a.id.localeCompare(b.id));

/** A made-up lost game: his chances at his turns (he plays White). */
async function game(id: string, playedAt: number, chances: number[], result = 'loss') {
  await writeRecord(root, 'games', { id, playedAt, result, termination: 'checkmate', playerColor: 'white' });
  await writeRecord(root, 'analyses', {
    id, gameId: id, ledger: [],
    moves: chances.map((w, i) => ({ ply: 2 * i + 1, moveNumber: i + 1, isPlayer: true, san: 'x', fenBefore: `${id} f${i + 1}`, winBefore: w, winAfter: chances[i + 1] ?? 5, phase: 'middlegame' })),
  });
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'chess-coach-win-'));
  setDataDir(root);
  asked.length = 0;
  answer = () => 83;
  await game('old', 1, [50, 80, 88, 40]);
  await game('new', 2, [50, 80, 88, 40]);
  await game('won', 3, [50, 80, 88, 90], 'win');
});
afterEach(async () => {
  setDataDir(null);
  await fs.rm(root, { recursive: true, force: true });
});

describe('the second look at the wins that got away', () => {
  it('looks at the newest game first, only where a win got away, and saves his chance', async () => {
    const status = { winsWaiting: 0 };
    await checkWins(status, [engine]);
    expect(asked).toEqual(['new f3', 'old f3']);
    expect(await saved()).toMatchObject([{ id: 'new', ply: 5, win: 83 }, { id: 'old', ply: 5, win: 83 }]);
    expect(status.winsWaiting).toBe(0);
  });
  it('never looks twice at the same turn, but again when a new analysis names another one', async () => {
    await checkWins({ winsWaiting: 0 }, [engine]);
    asked.length = 0;
    await checkWins({ winsWaiting: 0 }, [engine]);
    expect(asked).toEqual([]);
    await game('old', 1, [50, 80, 88, 86, 40]);
    setDataDir(root); // a fresh read of the games
    await checkWins({ winsWaiting: 0 }, [engine]);
    expect(asked).toEqual(['old f4']);
  });
  it('a look that fails is tried again later, and the others go on', async () => {
    answer = (fen) => { if (fen.startsWith('new')) throw new Error('The engine took too long.'); return 83; };
    const status = { winsWaiting: 0 };
    await checkWins(status, [engine]);
    expect((await saved()).map((c) => c.id)).toEqual(['old']);
    expect(status.winsWaiting).toBe(1);
  });
  it('saves nothing for a game deleted while it works', async () => {
    const slow = { ...engine, analyse: async () => { await clearAll(root); return [{ uci: 'e2e4', san: 'e4', win: 83, pv: ['e2e4'], depth: 20 }]; } } as CoachEngine;
    await checkWins({ winsWaiting: 0 }, [slow]);
    expect(await saved()).toEqual([]);
  });
});
