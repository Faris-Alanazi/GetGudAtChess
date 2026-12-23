// Made-up games for the coach's tests: a small position, his move in it, and what the engine says about both.
import type { Color, EngineLine, GameAnalysis, GameRecord, LedgerEvent, MoveRecord, SpotId } from '../../contracts/types';
import { load, playUci, uciToSan } from '../../core/board';
import { winPercent } from '../../core/win';
import type { Look } from '../../why/why';
import { momentOf, type LessonMoment } from './moments';

export interface Slip {
  fen: string;
  uci: string;
  /** Their best answer to it and what follows; the engine's own line before it. */
  refutation: string[];
  best: string[];
  /** His winning chance before and after the move. */
  before: number;
  after: number;
  ply?: number;
  spot?: SpotId;
  depthPlies?: number;
  spent?: number;
  clock?: number;
  /** Their move just before his: the position it was played in, and the move. */
  prev?: { fen: string; uci: string };
}

const step = (fen: string, uci: string): string => {
  const c = load(fen);
  if (!c || !playUci(c, uci)) throw new Error(`not a move: ${uci} in ${fen}`);
  return c.fen();
};

export function records(s: Slip): { m: MoveRecord; e: LedgerEvent; prev?: MoveRecord } {
  const color: Color = s.fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const ply = s.ply ?? (color === 'white' ? 41 : 42);
  const cost = Math.max(0, s.before - s.after);
  const m = {
    ply, moveNumber: Math.ceil(ply / 2), color, isPlayer: true, san: uciToSan(s.fen, s.uci) ?? s.uci, uci: s.uci, fenBefore: s.fen, fenAfter: step(s.fen, s.uci),
    winBefore: s.before, winAfter: s.after, loss: cost, phase: 'middlegame', bestUci: s.best[0], bestSan: uciToSan(s.fen, s.best[0]) ?? undefined,
    lines: [{ uci: s.best[0], san: '', win: s.before, pv: s.best, depth: 20 }], refutation: s.refutation,
    ...(s.spent !== undefined ? { timeSpent: s.spent } : {}), ...(s.clock !== undefined ? { clockAfter: s.clock } : {}),
  } as unknown as MoveRecord;
  const e = {
    id: `g:${ply}`, gameId: 'g', ply, cost, refutation: s.refutation, playedUci: s.uci, depthPlies: s.depthPlies ?? 1, ...(s.spot ? { spot: s.spot } : {}),
  } as unknown as LedgerEvent;
  const prev = s.prev ? {
    ply: ply - 1, moveNumber: Math.ceil((ply - 1) / 2), color: color === 'white' ? 'black' : 'white', isPlayer: false, san: uciToSan(s.prev.fen, s.prev.uci) ?? '',
    uci: s.prev.uci, fenBefore: s.prev.fen, fenAfter: s.fen, winBefore: 100 - s.before, winAfter: 100 - s.before, loss: 0,
  } as unknown as MoveRecord : undefined;
  return { m, e, ...(prev ? { prev } : {}) };
}

/** One slip as a moment of a lesson. */
export function moment(s: Slip, over: Partial<LessonMoment> = {}): LessonMoment {
  const { m, e, prev } = records(s);
  const x = momentOf('g', m, e, prev);
  if (!x) throw new Error('this slip gives no moment');
  return { ...x, ...over };
}

/** A whole game made of slips (and quiet moves of his between them), lost unless told otherwise. */
export function game(slips: Slip[], over: Partial<GameRecord> = {}, more: Partial<GameAnalysis> = {}): { g: GameRecord; a: GameAnalysis } {
  const all = slips.map(records);
  return {
    g: { id: 'g', result: 'loss', termination: 'checkmate', speed: 'rapid', playedAt: 1, ...over } as unknown as GameRecord,
    a: {
      id: 'g', gameId: 'g', moves: all.flatMap((x) => [...(x.prev ? [x.prev] : []), x.m]), ledger: all.map((x) => x.e), chances: [], threats: [], summary: {}, ...more,
    } as unknown as GameAnalysis,
  };
}

/** An engine that knows only these positions: [position, its line, centipawns for the side to move (or 'm3', '-m2')]. */
export function engine(...known: [fen: string, pv: string[], score: number | string][]): Look {
  const key = (f: string) => f.split(' ').slice(0, 2).join(' ');
  return async (fen) => {
    const hit = known.find(([f]) => key(f) === key(fen));
    if (!hit) throw new Error(`the engine was asked about a position the test does not know: ${fen}`);
    const [, pv, score] = hit;
    const mate = typeof score === 'string' ? Number(score.replace('m', '')) : undefined;
    const cp = typeof score === 'number' ? score : undefined;
    return [{ uci: pv[0], san: uciToSan(fen, pv[0]) ?? pv[0], ...(cp !== undefined ? { cp } : {}), ...(mate !== undefined ? { mate } : {}), win: winPercent(cp, mate), pv, depth: 20 } satisfies EngineLine];
  };
}

export { step };

/** The small positions the tests use again and again. He is the side to move. */
export const SLIPS = {
  /** The knight goes to e5, where the pawn takes it. */
  intoTake: { fen: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1', uci: 'f3e5', refutation: ['d6e5', 'e1e2', 'e8e7'], best: ['f3d4', 'e8e7'], before: 60, after: 20, spot: 'safe.into_take' },
  /** The bishop attacks the knight; the king moves instead. */
  ignored: { fen: '4k3/8/8/8/6b1/5N2/8/4K3 w - - 0 1', uci: 'e1f1', refutation: ['g4f3', 'f1f2', 'f3h5'], best: ['f3d4', 'e8e7'], before: 50, after: 15, spot: 'threat.ignored' },
  /** The rook leaves the back row: checkmate. */
  mate: { fen: '4r1k1/8/8/8/8/8/5PPP/3R2K1 w - - 0 1', uci: 'd1d7', refutation: ['e8e1'], best: ['g2g3', 'e8e1', 'g1g2'], before: 50, after: 0, spot: 'safe.mate' },
  /** He is Black and had checkmate in one. */
  missedMate: { fen: '4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', uci: 'g8f8', refutation: ['g2g3', 'f8e7'], best: ['e8e1'], before: 100, after: 80, spot: 'chance.mate' },
  /** A knight nobody guards. */
  freePiece: { fen: '4k3/8/7n/8/8/8/8/2B1K3 w - - 0 1', uci: 'e1e2', refutation: ['h6f5', 'e2d3'], best: ['c1h6', 'e8e7'], before: 90, after: 52, spot: 'chance.free_piece' },
  /** A knight fork that wins the rook. */
  fork: { fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', uci: 'e1e2', refutation: ['a8a5', 'b5c3'], best: ['b5c7', 'e8d7', 'c7a8'], before: 85, after: 25, spot: 'chance.fork' },
  /** Nothing is won or lost, the move is only weaker. */
  quiet: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', uci: 'f2f3', refutation: ['e7e5', 'e2e4'], best: ['e2e4', 'e7e5'], before: 53, after: 42, spot: 'better.opening' },
} satisfies Record<string, Slip>;
