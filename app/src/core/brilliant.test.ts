// The deep Brilliant check: a move is only Brilliant when the Brilliant rule still
// holds at a search of 10 million nodes or more, saved on the move. The rule (core/special.ts checkedVerdict), the
// search of the candidates (core/brilliant.ts), the catch-up of saved games, and the check inside analyseGame.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { BrilliantCheck, EngineLine, GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { ENGINE } from '../contracts/config';
import { analyseGame } from './analyse';
import { BRILLIANT_STAMP, brilliantChecked, checkBrilliants, checkOwnOf, withBrilliantCheck, type CheckLook } from './brilliant';
import type { EnginePool } from './engine/pool';
import { marksOf, withMarks } from './marks';
import { BRILLIANT_CHECK, SPECIAL_VERSION, brilliantCandidates, checkedFacts } from './special';
import { winPercent } from './win';

/** Plays a line and fails loudly if a move in it is not legal (so a typo in a test line cannot hide). */
function legal(fen: string, moves: string[]): string {
  const c = new Chess(fen);
  for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.slice(4) || undefined });
  return c.fen();
}

// The classic bishop sacrifice on h7 (also in special.test.ts): 1.Bxh7+ Kxh7 2.Ng5+ Kg8 3.Qh5.
const GIFT = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1';
const GIFT_LINE = ['g8h7', 'f3g5', 'h7g8', 'd1h5'];
const AFTER = legal(GIFT, ['d3h7']);

const line = (uci: string, win: number, pv: string[]): EngineLine => ({ uci, san: uci, win, pv, depth: 20 });
/** The lines before 1.Bxh7+: it is the engine's first choice, castling keeps 55. */
const P = [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 55, ['e1g1', 'c7c5'])];
/** The same, but castling only keeps 45: Bxh7+ is also "the only good move" (Great by the numbers). */
const P_ONLY = [line('d3h7', 62, ['d3h7', ...GIFT_LINE]), line('e1g1', 45, ['e1g1', 'c7c5'])];
/** The lines after it (Black to move): Kxh7, and White keeps 61. */
const Q = [line('g8h7', 39, GIFT_LINE)];
/** Deeper, Black is better after Kxh7: the sacrifice fails. */
const Q_FAILS = [line('g8h7', 70, GIFT_LINE)];

const TEN_M = BRILLIANT_CHECK.nodes;
const check = (o: Partial<BrilliantCheck> = {}): BrilliantCheck => ({ nodes: TEN_M, engine: 'lite', before: P, after: Q, ...o });

/** One saved move in the shape the app stores. */
function rec(ply: number, fenBefore: string, uci: string, o: Partial<MoveRecord> = {}): MoveRecord {
  const c = new Chess(fenBefore);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined });
  const winBefore = o.winBefore ?? 60;
  const loss = o.loss ?? 0;
  return {
    ply, moveNumber: Math.ceil(ply / 2), color: m.color === 'w' ? 'white' : 'black', isPlayer: m.color === 'w',
    san: m.san, uci, fenBefore, fenAfter: c.fen(), winBefore, winAfter: winBefore - loss, loss,
    accuracy: 90, label: 'best', bestUci: uci, bestSan: m.san, whiteWinAfter: 50, phase: 'middlegame',
    clockState: 'unknown', decided: false, ...o,
  };
}

/** A saved game of two moves, 1.Bxh7+ Kxh7, both positions with the analysis's own deep look (at 1M nodes). */
function game2(o: { lines?: EngineLine[]; next?: EngineLine[]; check?: BrilliantCheck } = {}): MoveRecord[] {
  return [
    rec(1, GIFT, 'd3h7', { winBefore: 62, loss: 1, secondWin: 55, deep: true, lines: o.lines ?? P, ...(o.check ? { brilliantCheck: o.check } : {}) }),
    rec(2, AFTER, 'g8h7', { winBefore: 39, deep: true, lines: o.next ?? Q }),
  ];
}

describe('the rule: a Brilliant stands only when its saved deep check holds', () => {
  it('without a check, the Brilliant the rule picks is not given: the move keeps its plain mark', () => {
    expect(brilliantCandidates(game2())).toEqual([0]);
    expect(marksOf(game2())[0]).toEqual({ label: 'best' });
  });

  it('a check of 10 million nodes that holds: Brilliant, with the reason read from the deeper look', () => {
    const out = marksOf(game2({ check: check() }))[0];
    expect(out.special).toBe('brilliant');
    expect(out.specialWhy).toEqual({ gave: 'b', took: 'p', outcome: 'still_down' });
    expect(out.label).toBe('best');   // the plain mark underneath is never re-decided
  });

  it('a check below 10 million nodes decides nothing', () => {
    expect(marksOf(game2({ check: check({ nodes: 5_000_000 }) }))[0].special).toBeUndefined();
  });

  it('a check that does not hold gives the mark the move would otherwise have: here Great (the only good move)', () => {
    const failed = marksOf(game2({ lines: P_ONLY, check: check({ before: P_ONLY, after: Q_FAILS }) }))[0];
    expect(failed.special).toBe('great');
    expect(failed.specialWhy).toMatchObject({ altUci: 'e1g1' });
    // the same without any check, and Brilliant again when the check holds
    expect(marksOf(game2({ lines: P_ONLY }))[0].special).toBe('great');
    expect(marksOf(game2({ lines: P_ONLY, check: check({ before: P_ONLY }) }))[0].special).toBe('brilliant');
  });

  it('a check only confirms: it never makes Brilliant a move the rule does not pick at the analysis\'s own depth', () => {
    // at the analysis's depth the sacrifice fails (White drops to 30), the deeper check would say it works
    const moves = game2({ next: Q_FAILS, check: check() });
    expect(brilliantCandidates(moves)).toEqual([]);
    expect(marksOf(moves)[0].special).toBeUndefined();
  });

  it('a check without lines reuses the analysis\'s own look, when that was deep enough (Maximum, 16 million)', () => {
    const reused = game2({ check: { nodes: 16_000_000, engine: 'full' } });
    expect(checkedFacts(reused, 0)).not.toBeNull();
    expect(marksOf(reused)[0].special).toBe('brilliant');
  });

  it('the moves the rule picks are exactly those marksOf would call Brilliant if every check held', () => {
    const plain = game2();
    const held = plain.map((m, i) => (brilliantCandidates(plain).includes(i) ? { ...m, brilliantCheck: { nodes: 16_000_000, engine: 'lite' as const } } : m));
    const brilliant = marksOf(held).flatMap((k, i) => (k.special === 'brilliant' ? [i] : []));
    expect(brilliant).toEqual(brilliantCandidates(plain));
  });

  it('a move without the deep look at both positions, or one that gives checkmate, is never a candidate', () => {
    const shallow = game2();
    delete shallow[1].lines;
    expect(brilliantCandidates(shallow)).toEqual([]);
    const mateFen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    const mate = [rec(1, mateFen, 'd1d8', { deep: true, lines: [line('d1d8', 100, ['d1d8'])] })];
    expect(brilliantCandidates(mate)).toEqual([]);
  });
});

describe('checkBrilliants: the search of the candidates that lack their check', () => {
  const lookFor = (asked: { fen: string; nodes: number; lines: number }[], after = Q): CheckLook => async (fen, o) => {
    asked.push({ fen, ...o });
    return fen === GIFT ? P : fen === AFTER ? after : [];
  };

  it('searches both positions of the candidate at 10 million nodes, with the second look\'s lines, and nothing else', async () => {
    const asked: { fen: string; nodes: number; lines: number }[] = [];
    let planned = 0;
    const r = await checkBrilliants(game2(), lookFor(asked), { engine: 'lite', nodes: 1_000_000, lines: 3 }, (n) => { planned = n; });
    expect(planned).toBe(2);
    expect(asked.map((a) => [a.fen === GIFT ? 'before' : 'after', a.nodes, a.lines]).sort()).toEqual([['after', TEN_M, 3], ['before', TEN_M, 3]]);
    expect(r).toMatchObject({ added: 1, searches: 2 });
    expect(r!.moves[0].brilliantCheck).toEqual({ nodes: TEN_M, engine: 'lite', before: P, after: Q });
    expect(r!.moves[1].brilliantCheck).toBeUndefined();
  });

  it('a candidate that already has its check is not searched again', async () => {
    const asked: { fen: string; nodes: number; lines: number }[] = [];
    const r = await checkBrilliants(game2({ check: check() }), lookFor(asked), { engine: 'lite', nodes: 1_000_000, lines: 3 });
    expect(asked).toEqual([]);
    expect(r).toMatchObject({ added: 0, searches: 0 });
  });

  it('at Maximum the analysis\'s own second look is the check: no search, a check without lines', async () => {
    const asked: { fen: string; nodes: number; lines: number }[] = [];
    const r = await checkBrilliants(game2(), lookFor(asked), { engine: 'full', nodes: 16_000_000, lines: 3 });
    expect(asked).toEqual([]);
    expect(r!.moves[0].brilliantCheck).toEqual({ nodes: 16_000_000, engine: 'full' });
  });

  it('without the engine: a game that needs a search waits (null); one that needs none is done', async () => {
    expect(await checkBrilliants(game2(), null, { engine: 'lite', nodes: 1_000_000, lines: 3 })).toBeNull();
    expect(await checkBrilliants(game2(), null, { engine: 'full', nodes: 16_000_000, lines: 3 })).toMatchObject({ added: 1, searches: 0 });
  });
});

describe('the catch-up of a saved game (withBrilliantCheck)', () => {
  const saved = (o: Partial<GameAnalysis> = {}): GameAnalysis => ({
    id: 'g1', gameId: 'g1', budgetVersion: 'sf19-lite-250k-1m-v2', analysedAt: 1234, status: 'complete',
    specialVersion: SPECIAL_VERSION, eventsVersion: 12, moves: withMarks(game2()), ledger: [], chances: [], threats: [],
    summary: {} as GameAnalysis['summary'], ...o,
  });

  it('checks the candidates, works the marks out again and stamps the game; everything else stays (analysedAt too)', async () => {
    const before = saved();
    expect(before.moves[0].special).toBeUndefined();   // the rule already holds the Brilliant back
    expect(brilliantChecked(before)).toBe(false);
    let calls = 0;
    const r = await withBrilliantCheck(before, async (fen) => { calls++; return fen === GIFT ? P : Q; });
    expect(calls).toBe(2);
    const a = r!.analysis;
    expect(a.moves[0].special).toBe('brilliant');
    expect(a.brilliantStamp).toBe(BRILLIANT_STAMP);
    expect(brilliantChecked(a)).toBe(true);
    expect(a.analysedAt).toBe(1234);
    expect(a.budgetVersion).toBe('sf19-lite-250k-1m-v2');
    expect({ ...a, moves: [], brilliantStamp: undefined }).toEqual({ ...before, moves: [], brilliantStamp: undefined });
  });

  it('a check that fails at depth leaves the move with the mark it would otherwise have', async () => {
    const r = await withBrilliantCheck(saved(), async (fen) => (fen === GIFT ? P : Q_FAILS));
    expect(r!.analysis.moves[0].special).toBeUndefined();
    expect(r!.analysis.moves[0].label).toBe('best');
    expect(r!.analysis.moves[0].brilliantCheck?.after).toEqual(Q_FAILS);   // saved, so a recount needs no engine
    expect(marksOf(r!.analysis.moves)[0].special).toBeUndefined();
  });

  it('a game analysed with the full engine at Maximum needs no engine at all', async () => {
    const r = await withBrilliantCheck(saved({ budgetVersion: 'sf19-full-4m-16m-v2' }), null);
    expect(r!.searches).toBe(0);
    expect(r!.analysis.moves[0].brilliantCheck).toEqual({ nodes: 16_000_000, engine: 'full' });
    expect(r!.analysis.moves[0].special).toBe('brilliant');
  });

  it('a game without candidates only gets the stamp; one that needs the engine when it may not be used waits', async () => {
    const quiet = saved({ moves: withMarks(game2({ next: Q_FAILS })) });
    const r = await withBrilliantCheck(quiet, null);
    expect(r).toMatchObject({ added: 0, searches: 0 });
    expect(r!.analysis.moves).toEqual(quiet.moves);
    expect(r!.analysis.brilliantStamp).toBe(BRILLIANT_STAMP);
    expect(await withBrilliantCheck(saved(), null)).toBeNull();
  });

  it('a saved Brilliant without a check that the rule no longer picks is taken away too (marks worked out again)', async () => {
    const moves = withMarks(game2({ next: Q_FAILS }));
    moves[0] = { ...moves[0], special: 'brilliant', specialWhy: { gave: 'b', took: 'p', outcome: 'still_down' } };
    const r = await withBrilliantCheck(saved({ moves }), null);
    expect(r!.analysis.moves[0].special).toBeUndefined();
  });

  it('reads the engine and the second look from the stamp; a stamp it cannot read counts as Lite at Standard', () => {
    expect(checkOwnOf('sf19-lite-250k-1m-v2')).toEqual({ engine: 'lite', nodes: 1_000_000, lines: 3 });
    expect(checkOwnOf('sf19-full-4m-16m-v2')).toEqual({ engine: 'full', nodes: 16_000_000, lines: 3 });
    expect(checkOwnOf('sf19-lite-1m-4m-v2')).toEqual({ engine: 'lite', nodes: 4_000_000, lines: 3 });
    expect(checkOwnOf('something else')).toEqual({ engine: 'lite', nodes: 1_000_000, lines: 3 });
    // a game graded with 5 lines is checked with 5 lines too
    expect(checkOwnOf('sf19-lite-250k-1m-l5-v2')).toEqual({ engine: 'lite', nodes: 1_000_000, lines: 5 });
  });

  it('the stamp names the Brilliant rules too, so new rules bring the catch-up back', () => {
    expect(BRILLIANT_STAMP).toContain(`s${SPECIAL_VERSION}`);
  });
});

describe('the check inside a new analysis (analyseGame)', () => {
  const PGN = `[SetUp "1"]\n[FEN "${GIFT}"]\n\n1. Bxh7+ Kxh7 2. Ng5+ Kg8 3. Qh5 1-0`;
  const game: GameRecord = {
    id: 'g1', source: 'app', pgn: PGN, playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
    speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'win',
    termination: 'resignation', plyCount: 5,
  };

  /** A stand-in engine: the sacrifice's two positions as above (at 10M `deepAfter`), every other position level. */
  function pool(asked: { fen: string; nodes: number; multipv: number }[], deepAfter = Q): EnginePool {
    return {
      size: 1, ready: async () => {}, terminate: () => {},
      analyse: async (fen: string, o: { nodes: number; multipv: number }) => {
        asked.push({ fen, ...o });
        if (fen === GIFT) return P.slice(0, o.multipv);
        if (fen === AFTER) return (o.nodes >= TEN_M ? deepAfter : Q).slice(0, o.multipv);
        const moves = new Chess(fen).moves({ verbose: true });
        return moves.slice(0, Math.min(2, o.multipv)).map((m, k) => {
          const cp = k === 0 ? 20 : 10;
          return { uci: m.from + m.to, san: m.san, cp, win: winPercent(cp), pv: [m.from + m.to], depth: 20 };
        });
      },
    } as unknown as EnginePool;
  }

  it('at Standard: only the candidate\'s two positions get the 10M search, and the Brilliant stands when it holds', async () => {
    const asked: { fen: string; nodes: number; multipv: number }[] = [];
    const seen: [number, number][] = [];
    const a = await analyseGame(game, pool(asked), { onProgress: (d, t) => seen.push([d, t]) });
    const deep = asked.filter((x) => x.nodes === TEN_M);
    expect(deep.map((x) => (x.fen === GIFT ? 'before' : x.fen === AFTER ? 'after' : 'other')).sort()).toEqual(['after', 'before']);
    expect(deep.every((x) => x.multipv === ENGINE.pass2Lines)).toBe(true);
    expect(a.moves[0].special).toBe('brilliant');
    expect(a.moves[0].brilliantCheck).toMatchObject({ nodes: TEN_M, engine: 'lite' });
    expect(a.brilliantStamp).toBe(BRILLIANT_STAMP);
    // the progress counts the two extra searches
    expect(seen[seen.length - 1]).toEqual([asked.length, asked.length]);
  });

  it('at Standard, when the 10M search does not confirm it: no Brilliant, and the plain mark stays', async () => {
    const a = await analyseGame(game, pool([], Q_FAILS));
    expect(a.moves[0].special).toBeUndefined();
    expect(a.moves[0].label).toBe('best');
    expect(a.moves[0].brilliantCheck?.after).toEqual(Q_FAILS);
  });

  it('at Maximum: no extra search, the 16M second look is the check', async () => {
    const asked: { fen: string; nodes: number; multipv: number }[] = [];
    const budgets = { pass1Nodes: 4_000_000, pass1Lines: 2, pass2Nodes: 16_000_000, pass2Lines: 3 };
    const a = await analyseGame(game, pool(asked), { budgets, stamp: 'sf19-full-4m-16m-v2' });
    expect(asked.some((x) => x.nodes === TEN_M)).toBe(false);
    expect(a.moves[0].special).toBe('brilliant');
    expect(a.moves[0].brilliantCheck).toEqual({ nodes: 16_000_000, engine: 'full' });
  });

  it('switched off (brilliantCheck: false): no extra search, no Brilliant, and no stamp, so the catch-up does it later', async () => {
    const asked: { fen: string; nodes: number; multipv: number }[] = [];
    const a = await analyseGame(game, pool(asked), { brilliantCheck: false });
    expect(asked.some((x) => x.nodes === TEN_M)).toBe(false);
    expect(a.moves[0].special).toBeUndefined();
    expect(a.brilliantStamp).toBeUndefined();
  });

  it('when the engine fails on the check, the game is still analysed, without the Brilliant and without the stamp', async () => {
    const inner = pool([]);
    const failing = { ...inner, analyse: (fen: string, o: { nodes: number; multipv: number }) => (o.nodes === TEN_M ? Promise.reject(new Error('Engine error: gone')) : inner.analyse(fen, o)) } as unknown as EnginePool;
    const a = await analyseGame(game, failing);
    expect(a.moves[0].special).toBeUndefined();
    expect(a.brilliantStamp).toBeUndefined();
  });
});
