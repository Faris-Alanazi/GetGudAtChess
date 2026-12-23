// The proof run: checks the saved analyses against the rules, with the real engine.
//
//   A. Every saved move of every analysed game: is the move legal, do the numbers add up, and is the
//      label exactly the one the rules give for those numbers? (No engine. Expected: zero faults.)
//   B. The Brilliant and Great marks, worked out with the current rules for the most recent games,
//      next to what the old rules gave. Every new mark is listed with its reason.
//   C. How steady the engine's numbers are: saved winning chances against a look 16 times longer.
//
// It only reads local-data. Settings (environment):
//   AUDIT_OUT        folder for the report files (default: the system's temp folder + /chess-audit)
//   AUDIT_GAMES      how many of the most recent analysed games get part B (default 60)
//   AUDIT_POSITIONS  how many positions get part C (default 120)
//   AUDIT_SHARD      "k/n": this run does share k of n (run n of them side by side); default "0/1"
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { EngineLine, GameAnalysis, GameRecord, MoveRecord } from '../../src/contracts/types';
import { ENGINE } from '../../src/contracts/config';
import { winningCaptures } from '../../src/core/board';
import { SPECIAL_VERSION, looksLikeSacrifice, withSpecials } from '../../src/core/special';
import { marksOf } from '../../src/core/marks';
import { moveAccuracy } from '../../src/core/win';
import { closeEngine, getEngine } from '../../server/coach/nodeEngine';

const appRoot = process.cwd();
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const [shard, shards] = (process.env.AUDIT_SHARD || '0/1').split('/').map(Number);
const gamesWanted = Number(process.env.AUDIT_GAMES ?? 60);
const positionsWanted = Number(process.env.AUDIT_POSITIONS ?? 120);

function readAll<T>(collection: string): T[] {
  const dir = path.join(appRoot, 'local-data', collection);
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}

const analyses = readAll<GameAnalysis>('analyses');
const games = new Map(readAll<GameRecord>('games').map((g) => [g.id, g]));

/** The rules before this change (kept here only to compare). */
function oldSpecial(m: MoveRecord): 'brilliant' | 'great' | null {
  if (m.loss <= 2 && m.winBefore < 95 && m.winAfter >= 50) {
    if (winningCaptures(m.fenAfter).some((c) => c.gain >= 2)) return 'brilliant';
  }
  const top = m.loss < 0.5 || (m.bestUci !== undefined && m.bestUci === m.uci);
  if (top && !m.decided && m.secondWin !== undefined && m.winBefore - m.secondWin >= 15) return 'great';
  return null;
}

function play(fen: string, uci: string): string | null {
  try {
    const c = new Chess(fen);
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined });
    return c.fen();
  } catch {
    return null;
  }
}

/** A small repeatable random-number maker (so the same positions are picked every run). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const save = (name: string, data: unknown) => {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, name), JSON.stringify(data, null, 1));
};

describe(`proof run, share ${shard} of ${shards}`, () => {
  it.runIf(shard === 0)('A. every saved move: legal, numbers add up, label follows the rules', () => {
    const faults: Record<string, number> = {};
    const examples: Record<string, string> = {};
    const fault = (kind: string, where: string) => {
      faults[kind] = (faults[kind] ?? 0) + 1;
      examples[kind] ??= where;
    };
    const labels: Record<string, number> = {};
    const old = { brilliant: 0, great: 0 };
    let moves = 0;
    for (const a of analyses) {
      const marks = marksOf(a.moves);
      a.moves.forEach((m, i) => {
        moves++;
        const where = `${a.gameId} ply ${m.ply}`;
        labels[m.label] = (labels[m.label] ?? 0) + 1;
        const o = oldSpecial(m);
        if (o) old[o]++;
        if (play(m.fenBefore, m.uci) !== m.fenAfter) fault('the move does not lead to the saved position', where);
        if (m.bestUci && !play(m.fenBefore, m.bestUci)) fault('the best move is not legal', where);
        for (const v of [m.winBefore, m.winAfter, m.whiteWinAfter]) if (!(v >= 0 && v <= 100)) fault('a winning chance outside 0..100', where);
        if (Math.abs(m.loss - Math.max(0, m.winBefore - m.winAfter)) > 1e-9) fault('points lost is not before minus after', where);
        if (Math.abs(m.whiteWinAfter - (m.color === 'white' ? m.winAfter : 100 - m.winAfter)) > 1e-9) fault("White's chance does not match the mover's", where);
        if (Math.abs(m.accuracy - moveAccuracy(m.loss)) > 1e-9) fault('accuracy does not follow from the points lost', where);
        const next = a.moves[i + 1];
        if (next && Math.abs(next.winBefore - (100 - m.winAfter)) > 1e-6) fault('the next move starts from another number', where);
        if (m.label !== marks[i].label) fault('the label is not the one the rules give', where);
        if ((m.special ?? undefined) !== marks[i].special) fault('Brilliant or Great is not what the rules give', where);
      });
    }
    save('part-a.json', { analyses: analyses.length, moves, faults, examples, labels, oldRules: old });
    expect(faults).toEqual({});
  });

  it('B. Brilliant and Great with the current rules, on the most recent games', async () => {
    const engine = getEngine(appRoot);
    const recent = analyses
      .filter((a) => games.has(a.gameId))
      .sort((x, y) => (games.get(y.gameId)!.playedAt ?? 0) - (games.get(x.gameId)!.playedAt ?? 0))
      .slice(0, gamesWanted)
      .filter((_, i) => i % shards === shard);
    const rows: unknown[] = [];
    const totals = { games: 0, moves: 0, quickLooks: 0, longLooks: 0, ms: 0, lookedLikeSacrifice: 0 };
    for (const a of recent) {
      const quick = new Map<string, EngineLine[]>();
      const t0 = Date.now();
      const next = await withSpecials(a, async (fen, o) => {
        const lines = await engine.analyse(fen, o.deep ? ENGINE.pass2Nodes : ENGINE.pass1Nodes, o.lines);
        if (o.deep) totals.longLooks++;
        else {
          totals.quickLooks++;
          quick.set(fen, lines);
        }
        return lines;
      });
      totals.ms += Date.now() - t0;
      totals.games++;
      totals.moves += a.moves.length;
      expect(next.specialVersion).toBe(SPECIAL_VERSION);
      const g = games.get(a.gameId)!;
      next.moves.forEach((m, i) => {
        const before = a.moves[i];
        const pv = before.refutation?.length ? before.refutation : quick.get(m.fenAfter)?.[0]?.pv;
        const looked = !!pv && looksLikeSacrifice(m.fenBefore, m.uci, pv);
        if (looked) totals.lookedLikeSacrifice++;
        const o = oldSpecial(before);
        if (!m.special && !o && !looked) return;
        rows.push({
          game: a.gameId, playedAt: g.playedAt, opponent: g.opponentName, ply: m.ply, move: `${m.moveNumber}${m.color === 'white' ? '.' : '...'} ${m.san}`,
          byHim: m.isPlayer, oldRules: o, newRules: m.special ?? null, why: m.specialWhy ?? null, lookedLikeSacrificeOnQuickLook: looked,
          winBefore: Math.round(m.winBefore * 10) / 10, winAfter: Math.round(m.winAfter * 10) / 10, label: m.label,
          fenBefore: m.fenBefore, uci: m.uci, lineAfter: (m.refutation ?? pv ?? []).slice(0, 10),
        });
      });
    }
    save(`part-b-${shard}.json`, { totals, rows });
  });

  it('C. how steady the saved winning chances are against a much longer look', async () => {
    const engine = getEngine(appRoot);
    const rand = rng(20261121);
    const all: { fen: string; saved: number; deep: boolean }[] = [];
    for (const a of analyses) for (const m of a.moves) all.push({ fen: m.fenBefore, saved: m.winBefore, deep: !!m.deep });
    const picked: typeof all = [];
    for (let i = 0; i < positionsWanted && all.length; i++) picked.push(all[Math.floor(rand() * all.length)]);
    const mine = picked.filter((_, i) => i % shards === shard);
    const rows: unknown[] = [];
    for (const p of mine) {
      const long = await engine.analyse(p.fen, ENGINE.pass1Nodes * 16, 1);
      if (!long.length) continue;
      rows.push({ fen: p.fen, saved: p.saved, savedWasLongLook: p.deep, longer: long[0].win, diff: Math.abs(long[0].win - p.saved) });
    }
    save(`part-c-${shard}.json`, { rows });
    closeEngine();
  });
});
