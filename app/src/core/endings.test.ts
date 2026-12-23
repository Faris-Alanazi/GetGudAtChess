// The end of a game and the same-depth rule:
// a draw by rule on the board, the last move's Brilliant / Great, a checkmate, and the stalemate words.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { analyseGame } from './analyse';
import type { EnginePool } from './engine/pool';
import type { EngineLine, GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { ENGINE } from '../contracts/config';
import { parseGame } from './pgn';
import { winPercent } from './win';
import { recount } from './opponent';
import { markReason, marksOf } from './marks';
import { savedFacts, withSpecials } from './special';
import { drawByRule } from './drawn';

const game = (o: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', source: 'app', pgn: '', playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
  speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'win',
  termination: 'resignation', plyCount: 8, ...o,
});

type Val = { cp?: number; mate?: number; uci?: string };
type Script = Record<number, { quick?: Val[]; deep?: Val[] }>;

const fensOf = (pgn: string): string[] => {
  const p = parseGame(pgn);
  return [p.moves[0].fenBefore, ...p.moves.map((m) => m.fenAfter)];
};

function toLines(fen: string, vals: Val[]): EngineLine[] {
  const legal = new Chess(fen).moves({ verbose: true });
  if (!legal.length) return [];
  return vals.map((v, k) => {
    const uci = v.uci ?? (legal[k % legal.length].from + legal[k % legal.length].to);
    return { uci, san: uci, pv: [uci], depth: 20, ...(v.mate !== undefined ? { mate: v.mate } : { cp: v.cp ?? 0 }), win: winPercent(v.cp, v.mate) };
  });
}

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

const run = (pgn: string, script: Script, o: Partial<GameRecord> = {}, asked?: { fen: number; deep: boolean }[]) =>
  analyseGame(game({ pgn, ...o }), scriptedPool(fensOf(pgn), script, asked));

// ---------- A. a draw on the board at the end (decisions §8) ----------

const REPEAT = '1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2';
const drawGame = { playerColor: 'black' as const, result: 'draw' as const, termination: 'repetition' as GameRecord['termination'] };

describe('a draw by rule on the board at the end of the game (decisions §8)', () => {
  it('finds the rule that drew the game from the positions alone', () => {
    const moves = parseGame(REPEAT).moves;
    expect(drawByRule(moves)).toBe('repetition');
    expect(drawByRule(moves.slice(0, 7))).toBeNull();
    const one = (fenAfter: string) => [{ fenBefore: fenAfter, fenAfter }];
    expect(drawByRule(one('7k/5Q2/6K1/8/8/8/8/8 b - - 0 60'))).toBe('stalemate');
    expect(drawByRule(one('8/8/4k3/8/8/2K5/8/8 w - - 0 70'))).toBe('material');
    expect(drawByRule(one('8/8/4k3/8/8/2K5/8/4R3 b - - 100 90'))).toBe('fifty');
    expect(drawByRule(one('R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 30'))).toBeNull(); // checkmate is no draw
  });

  it('a move that repeats the position a third time is worth 50 after it, whatever the engine says', async () => {
    // Black was a little worse (47.2); the engine, blind to the repetition, says +3.00 for White at the end
    const a = await run(REPEAT, { 7: { quick: [{ cp: -30 }] }, 8: { quick: [{ cp: 300 }] } }, drawGame);
    const last = a.moves[7];
    expect(last.winAfter).toBe(50);
    expect(last.whiteWinAfter).toBe(50);
    expect(last.loss).toBe(0);
    expect(last.accuracy).toBe(100);
    expect(last.label).toBe('best');          // at least the engine's first choice: it could not see the draw
    expect(last.drawnEnd).toBe('repetition');
    expect(a.ledger.some((e) => e.ply === last.ply)).toBe(false);
    expect(markReason(last)).toBe('This repeats the position a third time: the game is a draw.');
  });

  it('a repetition from a winning position lets the win go, and the text says so', async () => {
    const a = await run(REPEAT, { 6: { quick: [{ cp: -400 }] }, 7: { quick: [{ cp: 400 }] }, 8: { quick: [{ cp: -300 }] } }, drawGame);
    const last = a.moves[7];
    expect(last.winAfter).toBe(50);
    expect(last.loss).toBeCloseTo(last.winBefore - 50, 6);
    expect(last.label).toBe('blunder');
    expect(a.ledger.some((e) => e.ply === last.ply)).toBe(true);
    expect(markReason(last)).toBe('This repeats the position a third time: the game is a draw. You let a winning position go.');
  });

  it('the recount of a saved game alone puts it right', async () => {
    const a = await run(REPEAT, { 7: { quick: [{ cp: -30 }] }, 8: { quick: [{ cp: 300 }] } }, drawGame);
    const { drawnEnd: _d, ...old } = a.moves[7];
    const saved: MoveRecord[] = [...a.moves.slice(0, 7), { ...old, winAfter: 24.9, whiteWinAfter: 75.1, loss: 22.3, accuracy: 20, label: 'blunder' }];
    const r = recount(game({ pgn: REPEAT, ...drawGame }), saved);
    const last = r.moves[7];
    expect([last.winAfter, last.loss, last.accuracy, last.label]).toEqual([50, 0, 100, 'best']);
    expect(r.ledger.some((e) => e.ply === last.ply)).toBe(false);
    expect(r.summary.accuracy).toBeCloseTo(a.summary.accuracy, 6);
  });
});

// ---------- B. the same depth before and after, for the last move ----------

const LOPEZ = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 1-0';

describe('the last move of a game: Brilliant and Great only on two numbers of the same depth', () => {
  // the reviewer's case: before 4.Ba4, Ba4 = 46.3 and O-O = 32.4; after it, the quick look 67.6, the long look 48.2
  const reviewer: Script = {
    6: { quick: [{ uci: 'b5a4', cp: -40.2 }, { uci: 'e1g1', cp: -200 }] },
    7: { quick: [{ cp: -200 }], deep: [{ cp: 20 }] },
  };

  it('the reviewer case: 4.Ba4 is not Great', async () => {
    const a = await run(LOPEZ, reviewer);
    expect(a.moves[6].special).toBeUndefined();
  });

  it('the recount of saved games with the engine (withSpecials) does not mix the depths either', async () => {
    const a = await run(LOPEZ, reviewer);
    const stale: GameAnalysis = { ...a, specialVersion: 0, moves: a.moves.map(({ special: _s, specialWhy: _w, ...m }) => m) };
    const fens = fensOf(LOPEZ);
    const look = async (fen: string, o: { deep: boolean; lines: number }) => {
      const i = fens.indexOf(fen);
      const s = reviewer[i] ?? {};
      return toLines(fen, (o.deep ? s.deep ?? s.quick : s.quick) ?? [{ cp: 20 }, { cp: 10 }]).slice(0, o.lines);
    };
    const r = await withSpecials(stale, look);
    expect(r.moves[6].special).toBeUndefined();
  });

  it('when the played move is not among the deep lines, the final position gets its own deep look', async () => {
    const asked: { fen: number; deep: boolean }[] = [];
    // position 6 is deep (a winning shot), position 7 would not be
    const a = await run(LOPEZ, {
      6: { quick: [{ uci: 'b5a4', cp: 1000 }, { uci: 'e1g1', cp: 0 }], deep: [{ uci: 'e1g1', cp: 1000 }, { uci: 'b5c4', cp: 900 }] },
      7: { quick: [{ cp: -800 }], deep: [{ cp: -900 }] },
    }, {}, asked);
    expect(asked.some((q) => q.fen === 7 && q.deep)).toBe(true);
    expect(a.moves[7 - 1].deepWinAfter).toBeCloseTo(100 - winPercent(-900), 6);
  });

  it('savedFacts: the last move is deep only when an after-number of the same depth is saved', async () => {
    const a = await run(LOPEZ, reviewer);
    const moves = a.moves;
    // the played move is one of the deep lines before it: that line's value is the number after
    const f = savedFacts(moves, 6);
    expect(f.deep).toBe(true);
    expect(f.input.winAfter).toBeCloseTo(winPercent(-40.2), 6);
    // no deep line for the move and no deep look after: no Brilliant, no Great
    const noLine = moves.map((m, i) => (i === 6 ? { ...m, lines: m.lines!.filter((l) => l.uci !== m.uci), deepWinAfter: undefined } : m));
    expect(savedFacts(noLine, 6).deep).toBe(false);
    // a deep look of the final position saved on the move: used
    const own = noLine.map((m, i) => (i === 6 ? { ...m, deepWinAfter: 48.2 } : m));
    expect(savedFacts(own, 6)).toMatchObject({ deep: true, input: { winAfter: 48.2 } });
  });
});

// ---------- C. checkmate is never Great or Brilliant (decisions §4b) ----------

const FOOL = '1. f3 e5 2. g4 Qh4# 0-1';   // a quiet mate (a capture that mates is already no Great: it wins material)

describe('a move that gives checkmate (decisions §4b)', () => {
  it('is never Great, it is Best', async () => {
    const a = await run(FOOL, { 3: { quick: [{ uci: 'd8h4', mate: 1 }, { uci: 'b8c6', cp: -300 }] } }, { result: 'loss' });
    expect(a.moves[3].special).toBeUndefined();
    expect(a.moves[3].label).toBe('best');
  });

  it('is Best even when the engine\'s first choice was another mate', async () => {
    const a = await run(FOOL, { 3: { quick: [{ uci: 'f8c5', mate: 2 }, { uci: 'd8h4', mate: 1 }] } }, { result: 'loss' });
    expect(a.moves[3].label).toBe('best');
    expect(marksOf(a.moves)[3].label).toBe('best');
  });
});

// ---------- D. stalemate words ----------

describe('the words for a move that stalemates', () => {
  const rec = {
    ply: 79, moveNumber: 40, color: 'white', isPlayer: true, san: 'Qf7', uci: 'e7f7', fenBefore: '', fenAfter: '',
    winBefore: 97.5, winAfter: 50, loss: 47.5, accuracy: 10, label: 'miss', bestSan: 'Qg7#', whiteWinAfter: 50,
    phase: 'endgame', clockState: 'ok', decided: true, missWhy: { kind: 'mate', mateIn: 1 }, drawnEnd: 'stalemate',
  } as unknown as MoveRecord;

  it('a missed mate that stalemates says the game is a draw', () => {
    expect(markReason(rec)).toBe('You had mate in 1 (40.Qg7#). This lets it go, and the game is a draw.');
  });

  it('a stalemate that is not a Miss says the game is a draw too', () => {
    expect(markReason({ ...rec, label: 'blunder', missWhy: undefined })).toBe('This makes the game a draw. You let a winning position go.');
    expect(markReason({ ...rec, label: 'best', missWhy: undefined, winBefore: 40, isPlayer: false })).toBe('This makes the game a draw.');
  });
});
