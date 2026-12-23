// The catch-up of the deep Brilliant check in the background (store/brilliantCatchUp.ts): which saved games it takes,
// when it holds back, and that it never saves onto an analysis that changed meanwhile.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import type { EngineLine, GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';

/** The engines are replaced: they answer from a table, and every search is noted. */
const engine = vi.hoisted(() => ({
  created: [] as { n: number; url: string }[],
  asked: [] as { fen: string; nodes: number }[],
  answer: (_fen: string): EngineLine[] => [],
  hold: null as Promise<void> | null,
}));
vi.mock('../core/engine/pool', () => ({
  EnginePool: class {
    constructor(n: number, url: string) { engine.created.push({ n, url }); }
    async analyse(fen: string, o: { nodes: number; multipv: number }) {
      engine.asked.push({ fen, nodes: o.nodes });
      if (engine.hold) await engine.hold;
      return engine.answer(fen);
    }
    terminate() {}
  },
}));

import { BRILLIANT_STAMP } from '../core/brilliant';
import { EVENTS_VERSION } from '../core/events';
import { SPECIAL_VERSION } from '../core/special';
import { OPPONENT_VERSION } from '../core/opponent';
import { withMarks } from '../core/marks';
import { useRun } from '../ui/analyse/runStore';
import { catchUpBrilliants, useBrilliantCheckProgress } from './brilliantCatchUp';
import { useOpponentSides } from './opponentSides';
import { useApp } from './useApp';

const GIFT = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';
const GIFT_LINE = ['g8h7', 'f3g5', 'h7g8', 'd1h5'];
const after = (() => { const c = new Chess(GIFT); c.move({ from: 'd3', to: 'h7' }); return c.fen(); })();
const line = (uci: string, win: number, pv: string[]): EngineLine => ({ uci, san: uci, win, pv, depth: 20 });
const P = [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
const Q = [line('g8h7', 39, GIFT_LINE)];

function rec(ply: number, fenBefore: string, uci: string, o: Partial<MoveRecord>): MoveRecord {
  const c = new Chess(fenBefore);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return {
    ply, moveNumber: Math.ceil(ply / 2), color: m.color === 'w' ? 'white' : 'black', isPlayer: m.color === 'w', san: m.san, uci,
    fenBefore, fenAfter: c.fen(), winBefore: 60, winAfter: 60, loss: 0, accuracy: 90, label: 'best', bestUci: uci, bestSan: m.san,
    whiteWinAfter: 50, phase: 'middlegame', clockState: 'unknown', decided: false, ...o,
  };
}

/** A counted analysis holding one Brilliant candidate (the bishop sacrifice on h7), analysed with `stamp`. */
function analysis(id: string, stamp = 'sf19-lite-250k-1m-v2', o: Partial<GameAnalysis> = {}): GameAnalysis {
  const moves = withMarks([
    rec(1, GIFT, 'd3h7', { winBefore: 62, winAfter: 61, loss: 1, secondWin: 55, deep: true, lines: P }),
    rec(2, after, 'g8h7', { winBefore: 39, winAfter: 39, deep: true, lines: Q }),
  ]);
  const summary = {} as GameAnalysis['summary'];
  return {
    id, gameId: id, budgetVersion: stamp, analysedAt: 7, status: 'complete', eventsVersion: EVENTS_VERSION, specialVersion: SPECIAL_VERSION, moves,
    ledger: [], chances: [], threats: [], summary, opponent: { version: OPPONENT_VERSION, ledger: [], chances: [], threats: [], summary }, ...o,
  };
}
const game = (id: string, playedAt: number) => ({ id, playedAt, plyCount: 2 }) as GameRecord;

let saved: GameAnalysis[] = [];
function setUp(analyses: GameAnalysis[], games: GameRecord[], allowed = true) {
  saved = [];
  useApp.setState({
    games,
    analyses: Object.fromEntries(analyses.map((a) => [a.id, a])),
    settings: { ...useApp.getState().settings, analyseOnThisDevice: allowed, analysisWorkers: 0 },
    saveAnalysis: async (a: GameAnalysis) => {
      saved.push(a);
      useApp.setState({ analyses: { ...useApp.getState().analyses, [a.id]: a } });
    },
  });
}

beforeEach(() => {
  engine.created = [];
  engine.asked = [];
  engine.hold = null;
  engine.answer = (fen) => (fen === GIFT ? P : fen === after ? Q : []);
  useRun.setState({ status: 'idle' });
  useOpponentSides.setState({ running: false });
});

describe('the background catch-up of the deep Brilliant check', () => {
  it('checks every counted game that lacks it, newest first, and saves each with the stamp; checked or uncounted games are left alone', async () => {
    const done = { ...analysis('done'), brilliantStamp: BRILLIANT_STAMP };
    const uncounted = { ...analysis('old'), eventsVersion: EVENTS_VERSION - 1 };
    setUp([analysis('a'), analysis('b'), done, uncounted], [game('a', 1), game('b', 2), game('done', 3), game('old', 4)]);
    await catchUpBrilliants();
    expect(saved.map((a) => a.id)).toEqual(['b', 'a']);
    expect(saved.every((a) => a.brilliantStamp === BRILLIANT_STAMP && a.moves[0].special === 'brilliant')).toBe(true);
    expect(saved.every((a) => a.analysedAt === 7)).toBe(true);
    // two engines at most, Lite (the games' own engine), and 10M-node searches only
    expect(engine.created).toHaveLength(1);
    expect(engine.created[0].n).toBeLessThanOrEqual(2);
    expect(engine.created[0].url).toContain('lite');
    expect(engine.asked.every((x) => x.nodes === 10_000_000)).toBe(true);
    expect(engine.asked).toHaveLength(4);
    expect(useBrilliantCheckProgress.getState()).toMatchObject({ running: false, done: 2, total: 2, failed: 0 });
  });

  it('takes the games that need no engine (analysed at Maximum) before the others, however old', async () => {
    setUp([analysis('new'), analysis('max', 'sf19-full-4m-16m-v2')], [game('new', 2), game('max', 1)]);
    await catchUpBrilliants();
    expect(saved.map((a) => a.id)).toEqual(['max', 'new']);
    expect(engine.asked).toHaveLength(2);
  });

  it('holds back while an analysis run is going or paused, or while the recount runs', async () => {
    for (const hold of [() => useRun.setState({ status: 'running' }), () => useRun.setState({ status: 'paused' }), () => useOpponentSides.setState({ running: true })]) {
      useRun.setState({ status: 'idle' });
      useOpponentSides.setState({ running: false });
      setUp([analysis('a')], [game('a', 1)]);
      hold();
      await catchUpBrilliants();
      expect(saved).toEqual([]);
      expect(engine.asked).toEqual([]);
    }
  });

  it('when Settings does not allow the engine here: a game analysed at Maximum is still done (no engine needed), the others wait', async () => {
    setUp([analysis('lite'), analysis('max', 'sf19-full-4m-16m-v2')], [game('lite', 2), game('max', 1)], false);
    await catchUpBrilliants();
    expect(engine.created).toEqual([]);
    expect(saved.map((a) => a.id)).toEqual(['max']);
    expect(saved[0].moves[0].brilliantCheck).toEqual({ nodes: 16_000_000, engine: 'full' });
    expect(useBrilliantCheckProgress.getState().waiting).toBe(1);
    // a second look finds nothing new to do while the setting stays off
    saved = [];
    await catchUpBrilliants();
    expect(saved).toEqual([]);
  });

  it('never saves onto an analysis that changed while the engine searched (a game analysed again keeps its own result)', async () => {
    let letGo = () => {};
    engine.hold = new Promise<void>((r) => (letGo = r));
    setUp([analysis('a')], [game('a', 1)]);
    const running = catchUpBrilliants();
    await new Promise((r) => setTimeout(r, 0));
    const fresh = { ...analysis('a'), analysedAt: 99, brilliantStamp: BRILLIANT_STAMP };
    useApp.setState({ analyses: { a: fresh } });
    letGo();
    await running;
    expect(saved).toEqual([]);
    expect(useApp.getState().analyses.a).toBe(fresh);
  });
});
