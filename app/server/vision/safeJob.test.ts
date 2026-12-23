import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Chess } from 'chess.js';
import type { SafeCheck, Candidate } from '../../src/trainer/safe';
import type { SafeRound } from '../../src/trainer/types';

// The engine's answers are made up here: these tests are about which positions are looked at and what is saved.
const says = vi.hoisted(() => ({ bad: (_c: unknown): unknown => null, fine: (_c: unknown): unknown => null, asked: [] as string[] }));
vi.mock('./safe', () => ({
  checkNotSafe: async (_e: unknown, c: Candidate) => { says.asked.push(`bad ${c.gameId}:${c.ply}`); return says.bad(c); },
  checkSafe: async (_e: unknown, c: Candidate, spot: string) => { says.asked.push(`fine ${c.gameId}:${c.ply}`); return says.fine({ ...c, spot }); },
}));

import { setDataDir } from '../coach/data';
import { clearAll, readCollection, writeRecord } from '../fileStore';
import type { CoachEngine } from '../coach/nodeEngine';
import { byUse, fillSafeRounds, type SafeStatus } from './safeJob';

let root: string;
const engine = {} as CoachEngine;
const status = (): SafeStatus => ({ safeReady: 0, safeWaiting: 0 });
const saved = async () => (await readCollection<SafeCheck>(root, 'safe_rounds')).sort((a, b) => a.id.localeCompare(b.id));
const round = (c: Candidate, safe: boolean): SafeRound => ({ id: `safe:${c.gameId}:${c.ply}`, gameId: c.gameId, ply: c.ply, fen: c.fen, uci: c.uci, san: c.san, safe, mine: true, replies: [], line: [], cost: 0, spot: c.spot });

/** A game where White twice puts the knight where a pawn can take it: once it cost 30 points, once nothing. The number makes the positions of two games differ. */
function game(n: number, playedAt: number) {
  const before = `r1bqkbnr/pppp1pp1/2n4p/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 ${n}`.replace('PPPP1PPP', ['PPPP1PPP', '1PPP1PPP', 'P1PP1PPP', 'PP1P1PPP', 'PPPP2PP', 'PPPP1P1P'][n]);
  const c = new Chess(before);
  c.move('Ng5');
  const move = (ply: number, loss: number) => ({ ply, moveNumber: ply >> 1, isPlayer: true, san: 'Ng5', uci: 'f3g5', fenBefore: before.replace(' w KQkq', ply === 9 ? ' w KQkq' : ' w KQ'), fenAfter: c.fen(), winBefore: 55, loss, decided: false, phase: 'opening' });
  const id = `g${n}`;
  return {
    game: { id, playedAt, speed: 'rapid', plyCount: 60, source: 'chesscom', rated: true },
    analysis: { id, gameId: id, analysedAt: 1, moves: [move(9, 30), move(11, 0.2)], ledger: [{ id: `${id}:9`, gameId: id, ply: 9, spot: 'safe.into_take', cost: 30 }] },
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'chess-coach-safe-'));
  setDataDir(root);
  says.asked.length = 0;
  says.bad = (c) => round(c as Candidate, false);
  says.fine = (c) => round(c as Candidate, true);
  for (let n = 1; n <= 5; n++) {
    const g = game(n, n * 1000);
    await writeRecord(root, 'games', g.game);
    await writeRecord(root, 'analyses', g.analysis);
  }
});
afterEach(async () => {
  setDataDir(null);
  await fs.rm(root, { recursive: true, force: true });
});

describe('the stock of safe rounds', () => {
  it('is filled in pairs, the newest games first, and stops when there is enough', async () => {
    const s = status();
    await fillSafeRounds(s, [engine], 4);
    const all = await saved();
    expect(all.filter((c) => c.round?.safe === false)).toHaveLength(2);
    expect(all.filter((c) => c.round?.safe === true)).toHaveLength(2);
    expect(says.asked.filter((a) => a.startsWith('bad'))).toEqual(['bad g5:9', 'bad g4:9']);
    expect(all.filter((c) => c.round?.safe).every((c) => c.round!.spot === 'safe.into_take')).toBe(true);
    expect(s).toEqual({ safeReady: 4, safeWaiting: 0 });
  });
  it('rounds he has been asked are replaced; the others are not looked at again', async () => {
    await fillSafeRounds(status(), [engine], 4);
    says.asked.length = 0;
    await fillSafeRounds(status(), [engine], 4);
    expect(says.asked).toEqual([]);
    await writeRecord(root, 'trainer_answers', { id: 'a1', kind: 'safe', itemId: 'safe:g5:9' });
    await fillSafeRounds(status(), [engine], 4);
    expect(says.asked.filter((a) => a.startsWith('bad'))).toEqual(['bad g3:9']);
  });
  it('a position that is not certain is remembered with the reason, and the next one is taken', async () => {
    says.bad = (c) => ((c as Candidate).gameId === 'g5' ? 'the two looks do not agree' : round(c as Candidate, false));
    await fillSafeRounds(status(), [engine], 2);
    const all = await saved();
    expect(all.find((c) => c.id === 'safe:g5:9')).toMatchObject({ why: 'the two looks do not agree' });
    expect(all.find((c) => c.id === 'safe:g4:9')?.round).toBeTruthy();
  });
  it('without a safe move that looks like it the pair is not used: its looks would give it away', async () => {
    says.fine = () => 'it costs more on a closer look';
    const s = status();
    await fillSafeRounds(s, [engine], 4);
    expect((await saved()).some((c) => c.round)).toBe(false);
    expect(s.safeReady).toBe(0);
  });
  it('saves nothing for a game that is deleted while it works', async () => {
    let wiped = false;
    says.bad = (c) => c;
    says.bad = async (c) => {
      if (!wiped) { wiped = true; await clearAll(root); }
      return round(c as Candidate, false);
    };
    await fillSafeRounds(status(), [engine], 4);
    expect(await saved()).toEqual([]);
  });
});

it('the most useful first: what the kind costs him now, less for every game since', () => {
  const c = (gameId: string, spot: string) => ({ gameId, spot, ply: 1 }) as unknown as Candidate;
  const games = Array.from({ length: 201 }, (_, i) => ({ id: `n${i}`, playedAt: 1000 - i }));
  const order = byUse([c('n200', 'safe.into_take'), c('n0', 'safe.mate'), c('n100', 'safe.into_take'), c('n1', 'safe.into_take')], games as never, { 'safe.into_take': 12, 'safe.mate': 4 });
  expect(order.map((x) => `${x.gameId} ${x.spot}`)).toEqual(['n1 safe.into_take', 'n100 safe.into_take', 'n0 safe.mate', 'n200 safe.into_take']);
});
