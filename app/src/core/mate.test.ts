// A forced mate must stop reading like "+10 pawns": the stored mate distances, the mate-aware winning chance, and
// the promise that a saved game with none of the new fields behaves exactly as it does today.
import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { analyseGame } from './analyse';
import type { EnginePool } from './engine/pool';
import type { EngineLine, GameAnalysis, GameRecord, MoveRecord } from '../contracts/types';
import { labelFor, lineValue, moveAccuracy, sideAccuracy, winPercent } from './win';
import { recount } from './opponent';

const game = (o: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g1', source: 'app', pgn: '', playedAt: 1, timeControl: '180+2', baseSeconds: 180, incrementSeconds: 2,
  speed: 'blitz', rated: false, playerColor: 'white', playerName: 'me', opponentName: 'bot', result: 'win',
  termination: 'resignation', plyCount: 0, ...o,
});

/** The value the engine reports for one line, from the side-to-move's point of view. */
type Val = { cp?: number; mate?: number };

/**
 * A stand-in engine told exactly what to say: `script[i]` is the list of lines for the i-th position of the game
 * (position 0 is before the first move). Each line is given a legal first move so the rest of the code can read it.
 */
function scriptedPool(fens: string[], script: Val[][]): EnginePool {
  const index = new Map(fens.map((f, i) => [f, i]));
  return {
    size: 1,
    ready: async () => {},
    terminate: () => {},
    analyse: async (fen: string, opts: { multipv: number }) => {
      const i = index.get(fen);
      const vals = i === undefined ? [] : script[i] ?? [];
      const c = new Chess(fen);
      const legal = c.moves({ verbose: true });
      if (legal.length === 0) return [];        // mate or stalemate: the engine has nothing to say
      const out: EngineLine[] = vals.slice(0, opts.multipv).map((v, k) => {
        const m = legal[k % Math.max(1, legal.length)];
        const uci = m.from + m.to + (m.promotion ?? '');
        return { uci, san: m.san, pv: [uci], depth: 20, ...v, win: winPercent(v.cp, v.mate) };
      });
      return out;
    },
  } as unknown as EnginePool;
}

/** The game's positions: before the first move, then after every move. */
function fensOf(pgn: string): string[] {
  const c = new Chess();
  c.loadPgn(pgn);
  const history = c.history();
  const d = new Chess();
  const out = [d.fen()];
  for (const san of history) { d.move(san); out.push(d.fen()); }
  return out;
}

describe('mate distances on the saved move', () => {
  // 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#: White mates, Black walks into it.
  const pgn = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';
  const fens = fensOf(pgn);

  it('the sign follows the mover: + means the mover mates, - means the mover gets mated', async () => {
    // position 5 (after 3. Qh5, Black to move): Black is mated in 2; position 6 (after 3... Nf6): White mates in 1
    const script: Val[][] = fens.map(() => [{ cp: 20 }, { cp: 10 }]);
    script[5] = [{ mate: -2 }, { mate: -2 }];   // Black to move and losing: mated in 2
    script[6] = [{ mate: 1 }, { cp: 500 }];     // White to move: mates in 1
    const a = await analyseGame(game({ pgn, termination: 'checkmate', plyCount: 7 }), scriptedPool(fens, script));
    const qh5 = a.moves[4];                     // White's 3. Qh5
    const nf6 = a.moves[5];                     // Black's 3... Nf6
    expect(qh5.color).toBe('white');
    expect(qh5.mateIn).toBe(2);                 // after it, White mates in 2 (the engine says Black is mated in 2)
    expect(nf6.color).toBe('black');
    expect(nf6.mateIn).toBe(-1);                // after it, Black gets mated in 1
    // the mate the engine saw for its own best move, from the same mover's point of view
    expect(nf6.bestMateIn).toBe(-2);
    expect(a.moves[0].mateIn).toBeUndefined();  // a quiet position records no mate
    expect(a.moves[0].bestMateIn).toBeUndefined();
  });

  it('the mating move itself records a mate distance of 0', async () => {
    const script: Val[][] = fens.map(() => [{ cp: 20 }, { cp: 10 }]);
    const a = await analyseGame(game({ pgn, termination: 'checkmate', plyCount: 7 }), scriptedPool(fens, script));
    expect(a.moves[a.moves.length - 1].mateIn).toBe(0);
  });

  it('the engine\'s second-best move is stored, and is absent when there was only one line', async () => {
    const script: Val[][] = fens.map(() => [{ cp: 20 }, { cp: -30 }]);
    script[2] = [{ cp: 20 }];                   // only one line here
    script[4] = [{ cp: 20 }, { mate: 4 }];      // the second-best move mates
    const a = await analyseGame(game({ pgn, termination: 'checkmate', plyCount: 7 }), scriptedPool(fens, script));
    expect(a.moves[0].secondBest).toEqual({ cp: -30 });
    expect(a.moves[2].secondBest).toBeUndefined();
    expect(a.moves[4].secondBest).toEqual({ mateIn: 4 });
    // it survives being saved and read back
    const back = JSON.parse(JSON.stringify(a.moves[4])) as MoveRecord;
    expect(back.secondBest).toEqual({ mateIn: 4 });
  });
});

// The mate-aware value itself (lineValue, decisions §1: a shorter mate beats a longer one) is tested in marks.test.ts.
describe('lineValue without a mate', () => {
  it('is exactly today\'s number, cap and all', () => {
    for (const cp of [0, 35, -120, 900, 1000, 5000, -5000]) {
      expect(lineValue({ cp })).toBe(winPercent(cp));
    }
    expect(lineValue({})).toBe(winPercent());
  });
});

describe('a saved game with none of the new fields is untouched', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  /** A move record in the shape saved games have today: no mateIn, no bestMateIn, no secondBest. */
  function old(i: number, isPlayer: boolean, loss: number, bestUci?: string): MoveRecord {
    const c = new Chess(fen);
    const m = c.move('e4');
    return {
      ply: i + 1, moveNumber: Math.floor(i / 2) + 1, color: isPlayer ? 'white' : 'black', isPlayer,
      san: m.san, uci: 'e2e4', fenBefore: fen, fenAfter: c.fen(), winBefore: 60, winAfter: 60 - loss, loss,
      accuracy: moveAccuracy(loss), label: labelFor(loss, bestUci === 'e2e4', false)!, bestUci,
      whiteWinAfter: 60, phase: 'middlegame', clockState: 'unknown', decided: false,
    };
  }
  const moves = [
    old(0, true, 0, 'e2e4'), old(1, false, 3, 'a2a3'), old(2, true, 0.3, 'a2a3'),
    old(3, false, 8, 'a2a3'), old(4, true, 25, 'a2a3'), old(5, false, 0, 'e2e4'),
  ];

  it('every mark and both accuracy numbers stay the same', () => {
    const before = {
      labels: moves.map((m) => m.label),
      player: sideAccuracy(moves, 'player'),
      opponent: sideAccuracy(moves, 'opponent'),
    };
    const out = recount(game({ plyCount: moves.length }), moves);
    expect(out.moves.map((m) => m.label)).toEqual(before.labels);
    expect(out.summary.accuracy).toBe(before.player);
    expect(out.opponent!.summary.accuracy).toBe(before.opponent);
    // and the numbers themselves, worked out once by hand away from these functions
    expect(before.labels).toEqual(['best', 'good', 'excellent', 'inaccuracy', 'blunder', 'best']);
    expect(before.player).toBeCloseTo(54.5, 1);
    expect(before.opponent).toBeCloseTo(70.9, 1);
    const a = { moves, ledger: [], chances: [], threats: [] } as unknown as GameAnalysis;
    expect(a.moves.every((m) => m.mateIn === undefined && m.bestMateIn === undefined && m.secondBest === undefined)).toBe(true);
  });
});
