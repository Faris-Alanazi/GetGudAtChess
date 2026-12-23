// Real-engine check of the UCI handling and of a full game analysis. Slow, so it only runs when asked:
//   ENGINE_SMOKE=1 npx vitest run src/core/engine/smoke.test.ts
// The stockfish package can only be started once per process, so both checks share one engine.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { UciSession, toEngineLines } from './uci';
import type { EnginePool } from './pool';
import { analyseGame } from '../analyse';
import { chesscomGameToRecord } from '../pgn';

const run = !!process.env.ENGINE_SMOKE;

describe.skipIf(!run)('real Stockfish (Node)', () => {
  let session!: UciSession;
  let engine: { processCommand: (cmd: string) => void; terminate: () => void };

  beforeAll(async () => {
    const require = createRequire(import.meta.url);
    const init = require('stockfish') as (
      kind: string,
      onMessage: (line: string) => void,
    ) => { processCommand: (cmd: string) => void; terminate: () => void };
    engine = init('lite-single', (line) => session.receive(String(line)));
    session = new UciSession((cmd) => engine.processCommand(cmd));
    await session.init();
  }, 60_000);

  afterAll(() => engine?.terminate());

  it('analyses a mate-in-one and a normal position', async () => {
    const mateFen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    const mate = toEngineLines(mateFen, await session.search(mateFen, 20_000, 2));
    expect(mate[0].uci).toBe('a1a8');
    expect(mate[0].mate).toBe(1);
    expect(mate[0].san).toBe('Ra8#');
    expect(mate.length).toBe(2);

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const start = toEngineLines(startFen, await session.search(startFen, 50_000, 3));
    expect(start).toHaveLength(3);
    expect(new Set(start.map((l) => l.uci)).size).toBe(3);
    for (const l of start) {
      expect(l.cp).toBeTypeOf('number');
      expect(l.win).toBeGreaterThan(30);
      expect(l.win).toBeLessThan(70);
      expect(l.pv.length).toBeGreaterThan(0);
    }
    console.log('start position lines:', start.map((l) => `${l.san} cp ${l.cp} d${l.depth}`).join(', '));
  }, 60_000);

  it('analyses a short real game from the archive end to end', async () => {
    // only with a chess.com download kept next to the app (data/chesscom)
    const dir = fileURLToPath(new URL('../../../../data/chesscom/archives', import.meta.url));
    const profile = fileURLToPath(new URL('../../../../data/chesscom/profile.json', import.meta.url));
    if (!existsSync(dir) || !existsSync(profile)) return;
    const { username = '' } = JSON.parse(readFileSync(profile, 'utf8')) as { username?: string };
    let chain = Promise.resolve();
    const pool = {
      size: 1, ready: async () => {}, terminate: () => {},
      analyse: (fen: string, o: { nodes: number; multipv: number }) => {
        if (new Chess(fen).moves().length === 0) return Promise.resolve([]);
        const p = chain.then(() => session.search(fen, o.nodes, o.multipv)).then((r) => toEngineLines(fen, r));
        chain = p.then(() => undefined, () => undefined);
        return p;
      },
    } as unknown as EnginePool;
    const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    const games = JSON.parse(readFileSync(`${dir}/${files[0]}`, 'utf8')).games as unknown[];
    const recs = games.map((g) => chesscomGameToRecord(g, username)!).filter(Boolean);
    const g = recs.filter((r) => r.plyCount >= 12).sort((a, b) => a.plyCount - b.plyCount)[0];
    const t0 = Date.now();
    const a = await analyseGame(g, pool);
    expect(a.moves).toHaveLength(g.plyCount);
    for (const m of a.moves) {
      expect(m.winBefore).toBeGreaterThanOrEqual(0);
      expect(m.winBefore).toBeLessThanOrEqual(100);
      expect(m.loss).toBeGreaterThanOrEqual(0);
    }
    console.log(
      `game ${g.id}: ${g.plyCount} plies in ${Date.now() - t0} ms, accuracy ${a.summary.accuracy.toFixed(1)},`,
      `ledger ${a.ledger.map((e) => `${e.ply}:${e.cause}:${e.cost.toFixed(0)}`).join(' ')}`,
    );
  }, 600_000);
});
