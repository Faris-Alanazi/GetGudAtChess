// The three looks of board vision (src/core/vision.ts) over every move of the saved games: how big each answer
// is, how often a look finds nothing, and how fast it runs. No engine, no AI. It only READS the saved data.
//   AUDIT_DATA  folder with analyses/ (default: local-data of this app)
//   AUDIT_OUT   folder for the report (default: the system's temp folder + /chess-audit)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/vision.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { GameAnalysis } from '../../src/contracts/types';
import { LOOKS, answerOf, pictureOf, pictureWords } from '../../src/core/vision';

const dir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');

it('measures the three looks on every move', () => {
  const sizes: Record<string, number[]> = { attacks: [], danger: [], protection: [] };
  let moves = 0, broken = 0, ms = 0, worst = 0, beforeMistake = 0;
  const empty = { attacks: 0, danger: 0, protection: 0 } as Record<string, number>;
  const all3Empty = { n: 0 };
  const faults: string[] = [];
  for (const f of readdirSync(path.join(dir, 'analyses'))) {
    if (!f.endsWith('.json')) continue;
    const a = JSON.parse(readFileSync(path.join(dir, 'analyses', f), 'utf8')) as GameAnalysis;
    a.moves.forEach((m, i) => {
      if (m.ply <= 4) return;
      const t = performance.now();
      const p = pictureOf(m.fenBefore, m.uci);
      const d = performance.now() - t;
      ms += d;
      worst = Math.max(worst, d);
      if (!p) { broken++; return; }
      moves++;
      if (a.moves[i + 1]?.isPlayer && (a.moves[i + 1]?.loss ?? 0) >= 10) beforeMistake++;
      if (p.fenAfter !== m.fenAfter) faults.push(`${a.gameId} ply ${m.ply}: the move led to another position`);
      let none = 0;
      for (const look of LOOKS) {
        const n = answerOf(p, look).length;
        sizes[look].push(n);
        if (!n) { empty[look]++; none++; }
      }
      if (none === 3) all3Empty.n++;
      for (const l of pictureWords(p, 'white')) if (/undefined|null|NaN/.test(l.text)) faults.push(`${a.gameId} ply ${m.ply}: ${l.text}`);
    });
  }
  const dist = (xs: number[]) => {
    const c = [0, 0, 0, 0, 0, 0];
    for (const x of xs) c[Math.min(5, x)]++;
    return Object.fromEntries(c.map((n, k) => [k === 5 ? '5+' : String(k), Math.round((n / xs.length) * 1000) / 10]));
  };
  const report = {
    moves, broken, faults: faults.length, firstFaults: faults.slice(0, 5),
    msPerMove: Math.round((ms / Math.max(1, moves)) * 100) / 100, worstMs: Math.round(worst),
    movesJustBeforeHisMistake: beforeMistake,
    percentOfMovesWithThisManyAnswers: { attacks: dist(sizes.attacks), danger: dist(sizes.danger), protection: dist(sizes.protection) },
    percentNothingToFind: Object.fromEntries(LOOKS.map((l) => [l, Math.round((empty[l] / moves) * 1000) / 10])),
    percentAllThreeEmpty: Math.round((all3Empty.n / moves) * 1000) / 10,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'vision-summary.json'), JSON.stringify(report, null, 1));
  process.stdout.write(`VISION ${JSON.stringify(report)}\n`);
  expect(faults).toEqual([]);
});
