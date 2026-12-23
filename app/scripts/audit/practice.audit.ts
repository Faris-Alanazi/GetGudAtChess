// The board-vision practice picker (src/core/visionPicker.ts) measured on the saved games: how varied the
// stretches are, where in the game they come from, and how much each look asks for. No engine, no AI.
// It only READS the saved data.
//   AUDIT_DATA    folder with games/ and analyses/ (default: local-data of this app)
//   AUDIT_ROUNDS  how many stretches to pick (default 300)
//   AUDIT_OUT     folder for the report (default: the system's temp folder + /chess-audit)
// Run only this file:  npx vitest run --config scripts/audit/audit.config.ts scripts/audit/practice.audit.ts
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { GameAnalysis, GameRecord, VisionCheckFile } from '../../src/contracts/types';
import { VISION_VERSION, answerOf } from '../../src/core/vision';
import { pickStretch, type DangerOk } from '../../src/core/visionPicker';
import { LOOK_ORDER } from '../../src/eval/vision';

const dir = process.env.AUDIT_DATA || path.join(process.cwd(), 'local-data');
const rounds = Number(process.env.AUDIT_ROUNDS || 300);
const outDir = process.env.AUDIT_OUT || path.join(os.tmpdir(), 'chess-audit');

function readAll<T>(c: string): T[] {
  return readdirSync(path.join(dir, c)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, c, f), 'utf8')) as T);
}
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);

it('picks varied stretches with a fair amount to find', () => {
  const games = readAll<GameRecord>('games');
  const analyses: Record<string, GameAnalysis> = {};
  for (const a of readAll<GameAnalysis>('analyses')) analyses[a.gameId] = a;
  // look 2 only where the engine agrees (the checks the dev server saved; games not checked yet ask no look 2)
  let checks: VisionCheckFile[] = [];
  try {
    checks = readAll<VisionCheckFile>('vision_checks').filter((c) => c.version === VISION_VERSION);
  } catch {
    checks = [];
  }
  const ok = new Map(checks.map((c) => [c.id, new Set(c.ok)]));
  const dangerOk: DangerOk = (gameId, ply) => ({ ok: !!ok.get(gameId)?.has(ply) });
  const checkedGames = new Set(checks.map((c) => c.id));
  let lookTwoAsked = 0, lookTwoLeftOut = 0;
  const recent: string[] = [];
  const usedGames = new Set<string>();
  let made = 0, endsAtMistake = 0, repeatsWithin10 = 0, ms = 0;
  const moveNumbers: number[] = [];
  const sizes: Record<string, number[]> = { attacks: [], danger: [], protection: [] };
  for (let r = 0; r < rounds; r++) {
    const t = performance.now();
    const s = pickStretch(games, analyses, { seed: (Math.imul(r + 7, 2654435761) >>> 1), looks: LOOK_ORDER, avoid: new Set(recent.slice(-6)), dangerOk });
    ms += performance.now() - t;
    if (!s) continue;
    made++;
    if (recent.slice(-10).includes(s.gameId)) repeatsWithin10++;
    recent.push(s.gameId);
    usedGames.add(s.gameId);
    if (s.endsAtMistake) endsAtMistake++;
    for (const m of s.moves) {
      moveNumbers.push(Math.ceil(m.ply / 2));
      for (const l of m.looks) sizes[l].push(answerOf(m.picture, l).length);
      if (m.looks.includes('danger')) lookTwoAsked++;
      else lookTwoLeftOut++;
    }
  }
  const share = (xs: number[], f: (x: number) => boolean) => pct(xs.filter(f).length, xs.length);
  const report = {
    stretches: made, differentGames: usedGames.size, gamesAvailable: Object.keys(analyses).length,
    gamesCheckedByTheEngine: checkedGames.size,
    lookTwoAskedOnMovesPercent: pct(lookTwoAsked, lookTwoAsked + lookTwoLeftOut),
    sameGameWithinTheLast10Stretches: repeatsWithin10,
    endingAtOneOfHisMistakesPercent: pct(endsAtMistake, made),
    movesFromTheFirst10MovesPercent: share(moveNumbers, (n) => n <= 10),
    movesAfterMove25Percent: share(moveNumbers, (n) => n > 25),
    msToPickOne: Math.round(ms / Math.max(1, rounds)),
    perLook: Object.fromEntries(LOOK_ORDER.map((l) => [l, {
      nothingToFindPercent: share(sizes[l], (n) => n === 0), oneOrTwoPercent: share(sizes[l], (n) => n === 1 || n === 2),
      threeOrFourPercent: share(sizes[l], (n) => n >= 3), most: Math.max(...sizes[l]),
    }])),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'practice-summary.json'), JSON.stringify(report, null, 1));
  expect(made).toBeGreaterThan(rounds * 0.9);
  expect(Math.max(...LOOK_ORDER.map((l) => Math.max(...sizes[l])))).toBeLessThanOrEqual(4);
});
