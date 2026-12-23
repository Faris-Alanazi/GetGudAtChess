// The deep pass of the analysis: which positions get the long look, and what the long look may
// change. The positions where a forced mate can hide behind the +-10 pawn cap, and the moves whose best reply takes a
// piece, get it too; but it only decides Brilliant, Great and Miss, never a plain mark.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { analyseGame, deepPlan } from './analyse';
import type { EnginePool } from './engine/pool';
import type { EngineLine, GameRecord } from '../contracts/types';
import { ENGINE } from '../contracts/config';
import { parseGame } from './pgn';
import { winPercent } from './win';

const game = (o: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', source: 'app', pgn: '', playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
  speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'win',
  termination: 'resignation', plyCount: 8, ...o,
});

// Positions: 0 start, 1 after e4, 2 after e5, 3 after Nf3, 4 after Nc6, 5 after Bb5, 6 after a6, 7 after Bxc6, 8 after dxc6
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 1-0';

/** What the engine says about one position: a value, and the first move of its line when it matters. */
type Val = { cp?: number; mate?: number; uci?: string };
type Script = Record<number, { quick?: Val[]; deep?: Val[] }>;

function fensOf(pgn: string): string[] {
  const p = parseGame(pgn);
  return [p.moves[0].fenBefore, ...p.moves.map((m) => m.fenAfter)];
}

/** Lines in the shape the engine gives them; a line with no move named takes a legal move of the position. */
function toLines(fen: string, vals: Val[]): EngineLine[] {
  const legal = new Chess(fen).moves({ verbose: true });
  if (!legal.length) return [];
  return vals.map((v, k) => {
    const uci = v.uci ?? (legal[k % legal.length].from + legal[k % legal.length].to);
    return { uci, san: uci, pv: [uci], depth: 20, ...(v.mate !== undefined ? { mate: v.mate } : { cp: v.cp ?? 0 }), win: winPercent(v.cp, v.mate) };
  });
}

/** A stand-in engine told what to say at the quick budget and at the deep one. */
function scriptedPool(fens: string[], script: Script, asked: { fen: number; deep: boolean }[] = []): EnginePool {
  const index = new Map(fens.map((f, i) => [f, i]));
  return {
    size: 1, ready: async () => {}, terminate: () => {},
    analyse: async (fen: string, opts: { nodes: number; multipv: number }) => {
      const i = index.get(fen) ?? -1;
      const deep = opts.nodes === ENGINE.pass2Nodes;
      asked.push({ fen: i, deep });
      const s = script[i] ?? {};
      const vals = (deep ? s.deep ?? s.quick : s.quick) ?? [{ cp: 20 }, { cp: 10 }];
      return toLines(fen, vals).slice(0, opts.multipv);
    },
  } as unknown as EnginePool;
}

/** The quick lines of every position, as pass 1 would give them. */
function quickLines(fens: string[], script: Script): EngineLine[][] {
  return fens.map((f, i) => toLines(f, script[i]?.quick ?? [{ cp: 20 }, { cp: 10 }]));
}

describe('which positions get the deep look', () => {
  const fens = fensOf(PGN);
  const parsed = parseGame(PGN).moves;

  it('a position where the side to move sits on the cap (97.4 or more, 2.6 or less) gets it, for the facts only', () => {
    // White is +10 from the start, so no move loses anything and only the cap can send position 2 to the deep look
    const won: Script = { 0: { quick: [{ cp: 1000 }, { cp: 900 }] }, 1: { quick: [{ cp: -1000 }, { cp: -1100 }] }, 3: { quick: [{ cp: -1000 }, { cp: -1100 }] } };
    const plan = deepPlan(parsed, quickLines(fens, { ...won, 2: { quick: [{ cp: 1000 }, { cp: 900 }] } }), 'white');
    expect(plan.facts).toContain(2);
    expect(plan.plain).not.toContain(2);
    const low = deepPlan(parsed, quickLines(fens, { 2: { quick: [{ cp: -1000 }, { cp: -1100 }] } }), 'white');
    expect(low.facts).toContain(2);
    const near = deepPlan(parsed, quickLines(fens, { 2: { quick: [{ cp: 900 }, { cp: 800 }] } }), 'white');   // 96.5: not on the cap
    expect(near.facts).not.toContain(2);
  });

  it('the sacrifice sniff: when the best reply takes a piece of the mover\'s (not a pawn), both positions get it', () => {
    // 3... a6, and White's best reply is Bxc6, taking Black's knight
    const plan = deepPlan(parsed, quickLines(fens, { 6: { quick: [{ cp: 20, uci: 'b5c6' }, { cp: 10 }] } }), 'white');
    expect(plan.facts).toEqual(expect.arrayContaining([5, 6]));
    // a reply that takes nothing does not
    const none = deepPlan(parsed, quickLines(fens, { 6: { quick: [{ cp: 20, uci: 'e1g1' }, { cp: 10 }] } }), 'white');
    expect(none.facts).not.toContain(5);
  });

  it('a move that loses 5 or more still gets it as today, and there the deep numbers are the plain numbers', () => {
    // 4... dxc6: Black goes from 50 to about 25
    const plan = deepPlan(parsed, quickLines(fens, { 7: { quick: [{ cp: 0 }, { cp: -10 }] }, 8: { quick: [{ cp: 300 }, { cp: 290 }] } }), 'white');
    expect(plan.plain).toEqual(expect.arrayContaining([7, 8]));
    expect(plan.facts).not.toContain(7);
  });
});

describe('what the deep look may change', () => {
  const fens = fensOf(PGN);
  // White is completely winning from the start, so no move before 2. Nf3 loses anything: only the cap sends a
  // position to the deep look, not a loss
  const won: Script = { 0: { quick: [{ cp: 1000 }, { cp: 900 }] }, 1: { quick: [{ cp: -1000 }, { cp: -1100 }] } };

  it('it never re-decides a plain mark: the plain numbers stay those of the quick look', async () => {
    const script: Script = { ...won, 2: { quick: [{ cp: 1000 }, { cp: 900 }], deep: [{ cp: 400 }, { cp: 300 }] }, 3: { quick: [{ cp: -1000 }, { cp: -1100 }] } };
    const asked: { fen: number; deep: boolean }[] = [];
    const a = await analyseGame(game({ pgn: PGN }), scriptedPool(fens, script, asked));
    expect(asked).toContainEqual({ fen: 2, deep: true });          // the deep look was taken
    expect(a.moves[2].winBefore).toBeCloseTo(winPercent(1000), 6); // but the plain number is the quick one
    expect(a.moves[1].winAfter).toBeCloseTo(100 - winPercent(1000), 6);
    expect(a.moves[2].deep).toBe(true);                            // and the deep lines are kept for the marks
    expect(a.moves[2].lines?.[0].cp).toBe(400);
  });

  it('a forced mate hidden behind the cap is found by the deep look, and giving it up is a Miss', async () => {
    // before 2. Nf3 White "only" has +10 at the quick look; the deep look sees mate in 3. After Nf3 the game is level.
    const script: Script = {
      ...won,
      2: { quick: [{ cp: 1000, uci: 'd1h5' }, { cp: 900 }], deep: [{ mate: 3, uci: 'd1h5' }, { cp: 900 }] },
      3: { quick: [{ cp: 0 }, { cp: -10 }] },
    };
    const a = await analyseGame(game({ pgn: PGN }), scriptedPool(fens, script));
    const nf3 = a.moves[2];
    expect(nf3.loss).toBeGreaterThan(10);
    expect(nf3.label).toBe('miss');
    expect(nf3.missWhy).toEqual({ kind: 'mate', mateIn: 3 });
    expect(nf3.bestMateIn).toBe(3);
  });

  it('without the mate, the same move is a plain Blunder', async () => {
    const script: Script = { ...won, 2: { quick: [{ cp: 1000, uci: 'd1h5' }, { cp: 900 }] }, 3: { quick: [{ cp: 0 }, { cp: -10 }] } };
    const a = await analyseGame(game({ pgn: PGN }), scriptedPool(fens, script));
    expect(a.moves[2].label).toBe('blunder');
    expect(a.moves[2].missWhy).toBeUndefined();
  });
});

describe('engine settings: the chosen budgets and stamp', () => {
  it('uses the given node budgets in both looks (the final position too) and saves the given stamp', async () => {
    const fens = fensOf(PGN);
    const seen: { nodes: number; multipv: number }[] = [];
    const won: Script = { 0: { quick: [{ cp: 1000 }, { cp: 900 }] }, 1: { quick: [{ cp: -1000 }, { cp: -1100 }] } };
    const inner = scriptedPool(fens, won);
    const pool = { ...inner, analyse: (f: string, o: { nodes: number; multipv: number }) => {
      seen.push(o);
      return inner.analyse(f, { ...o, nodes: o.nodes === 4_000_000 ? ENGINE.pass2Nodes : ENGINE.pass1Nodes });
    } } as unknown as EnginePool;
    const budgets = { pass1Nodes: 1_000_000, pass1Lines: 2, pass2Nodes: 4_000_000, pass2Lines: 3 };
    const a = await analyseGame(game({ pgn: PGN }), pool, { budgets, stamp: 'sf19-full-1m-4m-v2' });
    expect(a.budgetVersion).toBe('sf19-full-1m-4m-v2');
    expect(seen.filter((o) => o.nodes === 1_000_000 && o.multipv === 2).length).toBe(fens.length);
    expect(seen.some((o) => o.nodes === 4_000_000 && o.multipv === 3)).toBe(true);
    expect(seen.every((o) => o.nodes === 1_000_000 || o.nodes === 4_000_000)).toBe(true);
  });
  it('without them: today\'s budgets and stamp', async () => {
    const fens = fensOf(PGN);
    const a = await analyseGame(game({ pgn: PGN }), scriptedPool(fens, {}));
    expect(a.budgetVersion).toBe(ENGINE.budgetVersion);
  });
});
