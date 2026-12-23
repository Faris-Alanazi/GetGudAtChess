// Our accuracy against chess.com's own, on the games where chess.com gave one (games reviewed on chess.com:
// its public archive then carries "accuracies"). Two ways of ours: the old plain average of move accuracies, and
// the Lichess method (core/win.ts accuracyOfPositions). Chess.com's formula (CAPS2) is private, so this shows how
// close each comes, not an exact match. It only READS the saved data and the downloaded archives.
//   AUDIT_DATA     folder with games/ and analyses/ (default: local-data of this app)
//   AUDIT_ARCHIVE  folder with the chess.com monthly archives (default: ../data/chesscom/archives)
//   AUDIT_OUT      folder for the report (default: the system's temp folder + /chess-audit)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/accuracy.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { GameAnalysis, GameRecord } from '../../src/contracts/types';
import { playerAccuracy, sideAccuracy } from '../../src/core/win';

const dir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const archive = process.env.AUDIT_ARCHIVE || path.join(process.cwd(), '..', 'data', 'chesscom', 'archives');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');

function readAll<T>(c: string): T[] {
  return readdirSync(path.join(dir, c)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, c, f), 'utf8')) as T);
}

interface Point { who: 'him' | 'opponent'; chesscom: number; plain: number; lichess: number }

function stats(points: Point[], key: 'plain' | 'lichess') {
  const d = points.map((p) => p[key] - p.chesscom);
  const n = d.length;
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const xs = points.map((p) => p[key]);
  const ys = points.map((p) => p.chesscom);
  const mx = mean(xs);
  const my = mean(ys);
  const cov = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
  const sx = Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0));
  const sy = Math.sqrt(ys.reduce((s, y) => s + (y - my) ** 2, 0));
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    points: n,
    averageOurs: r1(mx),
    averageChesscom: r1(my),
    oursMinusChesscom: r1(mean(d)),
    averageGap: r1(mean(d.map(Math.abs))),
    within5Percent: r1((100 * d.filter((x) => Math.abs(x) <= 5).length) / n),
    within10Percent: r1((100 * d.filter((x) => Math.abs(x) <= 10).length) / n),
    correlation: Math.round((cov / (sx * sy)) * 100) / 100,
  };
}

it('compares our accuracy with chess.com', () => {
  const official = new Map<string, { white: number; black: number }>();
  for (const f of readdirSync(archive).filter((x) => x.endsWith('.json'))) {
    const j = JSON.parse(readFileSync(path.join(archive, f), 'utf8')) as { games?: { uuid: string; accuracies?: { white: number; black: number } }[] };
    for (const g of j.games ?? []) if (g.accuracies) official.set(g.uuid, g.accuracies);
  }
  const analyses: Record<string, GameAnalysis> = {};
  for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
  const points: Point[] = [];
  for (const g of readAll<GameRecord>('games')) {
    const o = official.get(g.id);
    const a = analyses[g.id];
    if (!o || !a?.moves?.length) continue;
    const oppColor = g.playerColor === 'white' ? 'black' : 'white';
    for (const who of ['player', 'opponent'] as const) {
      const plain = playerAccuracy(a.moves, who);
      const lichess = sideAccuracy(a.moves, who);
      if (plain === undefined || lichess === undefined) continue;
      points.push({ who: who === 'player' ? 'him' : 'opponent', chesscom: o[who === 'player' ? g.playerColor : oppColor], plain, lichess });
    }
  }
  const report = {
    gamesWithChesscomAccuracy: official.size,
    gamesCompared: points.length / 2,
    plainAverage: stats(points, 'plain'),
    lichessMethod: stats(points, 'lichess'),
    himOnly: { plainAverage: stats(points.filter((p) => p.who === 'him'), 'plain'), lichessMethod: stats(points.filter((p) => p.who === 'him'), 'lichess') },
    examples: points.slice(0, 12).map((p) => ({ ...p, plain: Math.round(p.plain * 10) / 10, lichess: Math.round(p.lichess * 10) / 10 })),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'accuracy.json'), JSON.stringify(report, null, 1));
  expect(points.length).toBeGreaterThan(0);
});
