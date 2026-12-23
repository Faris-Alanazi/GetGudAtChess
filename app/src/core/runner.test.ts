import { describe, expect, it } from 'vitest';
import { AnalysisRunner } from './runner';
import type { EnginePool } from './engine/pool';
import type { GameAnalysis, GameRecord } from '../contracts/types';

const game = (id: string): GameRecord => ({
  id, pgn: '1. e4 e5 2. Nf3 Nc6 1-0', plyCount: 4, playedAt: 1, playerColor: 'white',
} as unknown as GameRecord);

describe('a run keeps one engine choice for every game', () => {
  it('makes its engines with the chosen address and analyses with the chosen budgets and stamp', async () => {
    const urls: string[] = [];
    const nodes = new Set<number>();
    const done: GameAnalysis[] = [];
    const makePool = (url: string | undefined) => {
      if (!url) throw new Error("no address");
      urls.push(url);
      return {
        size: 1, ready: async () => {}, terminate: () => {},
        analyse: async (_f: string, o: { nodes: number; multipv: number }) => { nodes.add(o.nodes); return []; },
      } as unknown as EnginePool;
    };
    const finished = new Promise<void>((resolve) => {
      const r = new AnalysisRunner({
        workers: 2,
        workerUrl: '/engine/sf/stockfish-19-single.js',
        budgets: { pass1Nodes: 62_500, pass1Lines: 2, pass2Nodes: 250_000, pass2Lines: 3 },
        stamp: 'sf19-full-62.5k-250k-v2',
        makePool,
        onGameDone: (a) => { done.push(a); if (done.length === 2) resolve(); },
        onProgress: () => {},
      });
      r.start([game('a'), game('b')]);
    });
    await finished;
    expect(urls).toEqual(['/engine/sf/stockfish-19-single.js', '/engine/sf/stockfish-19-single.js']);
    expect([...nodes]).toEqual([62_500]);
    expect(done.map((a) => a.budgetVersion)).toEqual(['sf19-full-62.5k-250k-v2', 'sf19-full-62.5k-250k-v2']);
  });
});
