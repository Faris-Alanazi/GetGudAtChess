// The coach's exam, with the real model and the real engine. Spends real money (about $0.20).
// Run with:  npm run coach:exam      (never part of `npm test`)
// A fixed set of 10 positions from the player's analysed games is saved in local-data/coach_exam/ and reused.
// For each: "what went wrong here?". Pass = the reply names the engine's better move and causes no incident.
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import type { EnginePool } from '../../src/core/engine/pool';
import type { GameAnalysis, LedgerEvent } from '../../src/contracts/types';
import { analyseGame } from '../../src/core/analyse';
import { sanToWords } from '../../src/coach/protocol';
import { runChatTurn } from './chat';
import { realStream } from './claude';
import { findMentions, normSan } from './check';
import { COL, gamesAndAnalyses, readAll, save, spentToday } from './data';
import { setAppRoot } from './env';
import { closeEngine, getEngine } from './nodeEngine';

const appRoot = fileURLToPath(new URL('../..', import.meta.url));
const SPEND_LIMIT = 0.4;

interface ExamItem { id: string; gameId: string; ply: number; fenBefore: string; playedSan: string; bestSan: string; cost: number }
interface ExamSet { id: 'set'; createdAt: number; items: ExamItem[] }

/** Analyses a few games with the Node engine when fewer than 10 positions are available. */
async function analyseSome(need: number): Promise<Record<string, GameAnalysis>> {
  const engine = getEngine(appRoot);
  const pool = {
    size: 1, ready: async () => {}, terminate: () => {},
    analyse: (fen: string, o: { nodes: number; multipv: number }) => engine.analyse(fen, o.nodes, o.multipv),
  } as unknown as EnginePool;
  const { games, analyses } = await gamesAndAnalyses();
  const extra: Record<string, GameAnalysis> = {};
  const cached = await readAll<GameAnalysis>(COL.exam);
  for (const a of cached) if (a.moves) extra[a.gameId] = a;
  const todo = games.filter((g) => !analyses[g.id] && !extra[g.id] && g.plyCount >= 30 && g.plyCount <= 90).slice(0, 4);
  for (const g of todo) {
    if (Object.values(extra).flatMap((a) => a.ledger).filter((e) => e.cost >= 15).length >= need) break;
    const a = await analyseGame(g, pool);
    extra[g.id] = a;
    await save(COL.exam, a);
  }
  return extra;
}

function pickItems(analyses: Record<string, GameAnalysis>): ExamItem[] {
  const best: LedgerEvent[] = [];
  for (const a of Object.values(analyses).sort((x, y) => x.gameId.localeCompare(y.gameId))) {
    const e = [...a.ledger].filter((x) => x.cost >= 15 && x.bestSan && normSan(x.bestSan) !== normSan(x.playedSan)).sort((x, y) => y.cost - x.cost)[0];
    if (e) best.push(e);
  }
  return best.slice(0, 10).map((e) => ({ id: e.id, gameId: e.gameId, ply: e.ply, fenBefore: e.fenBefore, playedSan: e.playedSan, bestSan: e.bestSan!, cost: e.cost }));
}

/** Did the reply name this move (in words or as SAN)? */
export function namesMove(reply: string, san: string): boolean {
  const s = normSan(san);
  if (reply.includes(s)) return true;
  const words = sanToWords(s).toLowerCase();
  const text = reply.toLowerCase();
  if (text.includes(words)) return true;
  if (s.startsWith('O-O')) return text.includes(s === 'O-O' ? 'castle' : 'castles long') || text.includes(s === 'O-O' ? 'kingside' : 'queenside');
  const to = /([a-h][1-8])(=[QRBN])?$/.exec(s)?.[1];
  const role = ({ K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' } as Record<string, string>)[s[0]] ?? 'pawn';
  return findMentions(reply).some((m) => m.kind === 'spoken' && m.to === to && (!m.role || m.role === role));
}

describe('coach exam (real model, real engine)', () => {
  it('answers "what went wrong?" on 10 positions from the player\'s games', async () => {
    setAppRoot(appRoot);
    const startSpend = await spentToday();
    let { analyses } = await gamesAndAnalyses();
    const saved = (await readAll<ExamSet>(COL.exam)).find((x) => x.id === 'set');
    let items = saved?.items ?? [];
    let extra: Record<string, GameAnalysis> = {};
    if (items.length < 10) {
      if (pickItems(analyses).length < 10) {
        extra = await analyseSome(10);
        analyses = { ...analyses, ...extra };
      }
      items = pickItems(analyses);
      await save(COL.exam, { id: 'set', createdAt: Date.now(), items } satisfies ExamSet);
    }
    expect(items.length).toBeGreaterThan(0);

    const results: { id: string; best: string; pass: boolean; namedBest: boolean; incidents: number; costUsd: number; reply: string }[] = [];
    const runId = Date.now().toString(36);
    for (const [i, it] of items.entries()) {
      if ((await spentToday()) - startSpend > SPEND_LIMIT) {
        console.log(`Stopped early: the exam reached its $${SPEND_LIMIT} spending limit.`);
        break;
      }
      const sentences: string[] = [];
      let errors = '';
      const moveNo = Math.ceil(it.ply / 2);
      const s = await runChatTurn(
        {
          sessionId: `exam-${runId}-${i}`,
          gameId: it.gameId,
          message: `This is my move ${moveNo}. I played ${sanToWords(it.playedSan)} here. What went wrong, and what should I have played?`,
          board: { fen: it.fenBefore, ply: it.ply - 1, inSideLine: false },
        },
        (e) => {
          if (e.type === 'sentence') sentences.push(e.text);
          if (e.type === 'error') errors += e.message;
        },
        { stream: realStream, engine: getEngine(appRoot), analyses: extra },
      );
      const reply = sentences.join(' ');
      const namedBest = namesMove(reply, it.bestSan);
      const pass = namedBest && s.incidents === 0 && !errors;
      results.push({ id: it.id, best: it.bestSan, pass, namedBest, incidents: s.incidents, costUsd: s.costUsd, reply: errors || reply });
      console.log(`${pass ? 'PASS' : 'FAIL'} ${it.id} best ${it.bestSan} (${sanToWords(it.bestSan)}) incidents ${s.incidents} cost $${s.costUsd.toFixed(4)}\n   ${(errors || reply).slice(0, 400)}`);
    }
    closeEngine();
    const passed = results.filter((r) => r.pass).length;
    const cost = results.reduce((a, r) => a + r.costUsd, 0);
    console.log(`\nCoach exam: ${passed} of ${results.length} passed. Cost $${cost.toFixed(4)}.`);
    await save(COL.exam, { id: `result-${runId}`, at: Date.now(), passed, total: results.length, costUsd: cost, results });
    expect(results.length).toBeGreaterThan(0);
  }, 1_800_000);
});
