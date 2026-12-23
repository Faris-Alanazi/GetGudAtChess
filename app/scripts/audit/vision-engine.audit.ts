// Proof of look 2 (what is in danger) against the engine, on every move of the player's games: the rule
// (src/core/vision.ts with trade.ts) beside the engine's second opinion (server/vision/verify.ts).
// It only READS the saved games and analyses. Several engines run side by side.
//   AUDIT_DATA     folder with games/ and analyses/ (default: local-data of this app)
//   AUDIT_OUT      folder for the report (default: the system's temp folder + /chess-audit)
//   AUDIT_ENGINES  engines side by side (default 8)
//   AUDIT_LIMIT    only the first N moves (default: all)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/vision-engine.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { pictureOf } from '../../src/core/vision';
import { newEngine } from '../../server/coach/nodeEngine';
import { CHECK_NODES, PAYS, WINS, checkDanger } from '../../server/vision/verify';

const dir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const ENGINES = Number(process.env.AUDIT_ENGINES || 8);
const LIMIT = Number(process.env.AUDIT_LIMIT || 0);

function readAll<T>(c: string): T[] {
  return readdirSync(path.join(dir, c)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, c, f), 'utf8')) as T);
}

it('checks look 2 against the engine on every move', async () => {
  const analyses: Record<string, GameAnalysis> = {};
  for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
  const games = readAll<GameRecord>('games').filter((g) => g.source === 'chesscom' && analyses[g.id]).sort((a, b) => b.playedAt - a.playedAt);
  let tasks = games.flatMap((g) => analyses[g.id].moves.map((m) => ({ gameId: g.id, ply: m.ply, fenBefore: m.fenBefore, uci: m.uci })));
  if (LIMIT) tasks = tasks.slice(0, LIMIT);

  const stats = {
    moves: tasks.length, checkMoves: 0, ok: 0, differs: 0, noCapture: 0,
    rule: { pieces: 0, saysDanger_engineAgrees: 0, saysDanger_takingIsAMistake: 0, saysSafe_engineAgrees: 0, saysSafe_engineSeesAWin: 0 },
    msPerMove: 0,
    pictureErrors: 0,
    engineErrors: 0,
  };
  const errors: string[] = [];
  const wrong: unknown[] = [];
  const t0 = performance.now();
  let next = 0;
  let done = 0;
  const progress = path.join(outDir, 'vision-engine-progress.txt');
  mkdirSync(outDir, { recursive: true });

  const worker = async () => {
    const engine = newEngine(process.cwd());
    try {
      while (next < tasks.length) {
        const t = tasks[next++];
        let p: ReturnType<typeof pictureOf> = null;
        try {
          p = pictureOf(t.fenBefore, t.uci);
        } catch (e) {
          stats.pictureErrors++;
          if (errors.length < 10) errors.push(`${t.fenBefore} ${t.uci}: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
        if (!p) continue;
        let check: Awaited<ReturnType<typeof checkDanger>>;
        try {
          check = await checkDanger(engine, p, CHECK_NODES);
        } catch (e) {
          stats.engineErrors++;
          if (errors.length < 10) errors.push(`engine ${p.fenAfter}: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
        if (check.status === 'check') stats.checkMoves++;
        else if (!check.pieces.length) stats.noCapture++;
        if (check.status === 'ok') stats.ok++;
        if (check.status === 'differs') stats.differs++;
        for (const x of check.pieces) {
          const wins = x.rule >= 1;
          stats.rule.pieces++;
          if (wins && x.agrees) stats.rule.saysDanger_engineAgrees++;
          else if (wins) stats.rule.saysDanger_takingIsAMistake++;
          else if (x.agrees) stats.rule.saysSafe_engineAgrees++;
          else stats.rule.saysSafe_engineSeesAWin++;
          if (!x.agrees && wrong.length < 80) wrong.push({ gameId: t.gameId, ply: t.ply, move: p.san, fen: p.fenAfter, square: x.square, gain: x.rule, overPass: x.overPass, overOther: x.overOther, full: x.full });
        }
        done++;
        if (done % 500 === 0) writeFileSync(progress, `${done} of ${tasks.length} moves, ${Math.round((performance.now() - t0) / 1000)} s\n`);
      }
    } finally {
      engine.close();
    }
  };
  await Promise.all(Array.from({ length: ENGINES }, worker));
  stats.msPerMove = Math.round(((performance.now() - t0) / Math.max(1, done)) * ENGINES);
  const report = { nodes: CHECK_NODES, wins: WINS, pays: PAYS, engines: ENGINES, stats, errors, wrong };
  writeFileSync(path.join(outDir, 'vision-engine.json'), JSON.stringify(report, null, 1));
  writeFileSync(progress, `done: ${done} of ${tasks.length} moves\n`);
  expect(done).toBeGreaterThan(0);
});
