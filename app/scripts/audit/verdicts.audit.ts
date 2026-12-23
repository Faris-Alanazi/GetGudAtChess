// Every skill of the Progress page with its yardstick and verdict, on the saved games. The opponent's side of
// each game is worked out here in memory when the saved analysis does not have it yet (about 40 seconds).
// It only READS the saved data.
//   AUDIT_DATA   folder with games/ and analyses/ (default: local-data of this app)
//   AUDIT_OUT    folder for the report (default: the system's temp folder + /chess-audit)
//   AUDIT_SPEED  blitz, rapid or all (default all)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/verdicts.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, ProfileSpeed } from '../../src/contracts/types';
import { hasOpponentSide, opponentSide } from '../../src/core/opponent';
import { allSkills, computeMatrix, peersMatrix, strengths, topLeaks, verdictLine, weaknesses, withVerdicts } from '../../src/eval';

const dir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');
const speed = (process.env.AUDIT_SPEED || 'all') as ProfileSpeed;

function readAll<T>(c: string): T[] {
  return readdirSync(path.join(dir, c)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, c, f), 'utf8')) as T);
}

it('gives every skill a yardstick and a verdict', () => {
  const games = readAll<GameRecord>('games');
  const analyses: Record<string, GameAnalysis> = {};
  for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
  let worked = 0;
  for (const g of games) {
    const a = analyses[g.id];
    if (a && !hasOpponentSide(a)) {
      analyses[g.id] = { ...a, opponent: opponentSide(g, a.moves) };
      worked++;
    }
  }
  const mine = computeMatrix(games, analyses, { speed });
  const peers = peersMatrix(games, analyses, speed);
  const m = withVerdicts(mine, peers.matrix);
  const r1 = (x: number | null | undefined) => (x == null ? null : Math.round(x * 10) / 10);
  const rows = allSkills(m).map((s) => ({
    id: s.id, name: s.name, him: r1(s.value), yardstick: s.yardstick ? `${s.yardstick.label}: ${r1(s.yardstick.value)}` : null,
    margin: r1(s.yardstick?.margin), verdict: s.verdict ?? `none (${s.noVerdict})`, examples: s.n,
  }));
  const report = {
    speed, games: mine.gamesUsed, opponentSidesWorkedOutHere: worked, peersReady: !!peers.matrix,
    strengths: strengths(m).map((s) => s.name), weaknesses: weaknesses(m).map((s) => s.name),
    groups: m.umbrellas.map((u) => `${u.name}: ${verdictLine(u)}`),
    topProblems: topLeaks(games, analyses, { speed, limit: 3 }).map((l) => `${l.name}: ${Math.round(l.costPerGame)} a game`),
    skills: rows,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `verdicts-${speed}.json`), JSON.stringify(report, null, 1));
  expect(peers.matrix).not.toBeNull();
});
