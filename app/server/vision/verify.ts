// The engine's second opinion on look 2 (what is in danger). The rule (src/core/trade.ts) plays the trade out;
// the engine looks at the whole position. A move is used for practice only when the two agree on every
// piece that can be taken.
//
// For each side, as if it were its move, and each piece of the other side it could take, the engine values (the
// taker's view, in pawns) its best capture of that piece, its best move that does not take that piece, and the
// position if it did nothing at all (the other side to move).
//   - The rule says "in danger" (taking it wins material): taking it must beat doing nothing by at least
//     PAYS. A pawn can be free to take and still be poison (the queen that takes it gets trapped by a quiet move):
//     then taking it does not even beat doing nothing. Having an even better move elsewhere is fine: the piece is
//     in danger all the same.
//   - The rule says "taking it does not win": taking it must not be clearly better (by WINS) than every other
//     move, unless the rule itself sees why (taking it starts something that wins elsewhere, like removing the
//     protector of another piece). Otherwise the engine sees a trick the rule does not, and the move is not used.
// A move that gives check is not used for look 2 at all: "if they could move now" makes no sense while a king
// is in check.
import { Chess } from 'chess.js';
import type { EngineLine } from '../../src/contracts/types';
import { bestTake } from '../../src/core/trade';
import type { Picture } from '../../src/core/vision';
import type { CoachEngine } from '../coach/nodeEngine';

export const CHECK_NODES = 60_000;
/** Taking it is clearly better than every other move: it wins something. */
export const WINS = 0.7;
/** Taking it beats doing nothing by at least this much: it is not poison. */
export const PAYS = 0.3;

export interface PieceCheck {
  square: string;
  /** The rule's gain (pawns): 1 or more = in danger. */
  rule: number;
  /** The best capture of it, minus doing nothing. */
  overPass: number;
  /** The best capture of it, minus the best move that does not take it (null when there is none). */
  overOther: number | null;
  /** Not in danger: what taking it wins when the taker may go on with anything the trade opens up. */
  full?: number;
  agrees: boolean;
}
export interface DangerCheck {
  status: 'ok' | 'check' | 'differs';
  /** Every piece that could be taken, with the rule's and the engine's numbers. */
  pieces: PieceCheck[];
}

/** Do the rule and the engine agree about one piece? (See the top of this file.) */
export function agreesOn(rule: number, overPass: number, overOther: number | null, full = 0): boolean {
  if (rule >= 1) return overPass >= PAYS;
  return overOther === null || overOther < WINS || full >= 1;
}

type Side = 'w' | 'b';
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

/** The same position with `side` to move (en passant cleared when the turn changes). */
export function withTurn(fen: string, side: Side): string {
  const f = fen.split(' ');
  if (f[1] === side) return fen;
  return [f[0], side, f[2] ?? '-', '-', f[4] ?? '0', f[5] ?? '1'].join(' ');
}

const pawns = (l: EngineLine | undefined): number => {
  if (!l) return 0;
  if (l.mate !== undefined) return l.mate > 0 ? 100 - l.mate : -100 - l.mate;
  return (l.cp ?? 0) / 100;
};

/** The engine's value, for the side to move, of its best move (among `moves` when given, uci), in pawns. */
async function bestOf(engine: CoachEngine, fen: string, moves: string[] | undefined, nodes: number): Promise<number> {
  return pawns((await engine.analyse(fen, nodes, 1, moves))[0]);
}
const r2 = (x: number) => Math.round(x * 100) / 100;

/** The engine's value of a position for the side to move (checkmated: -100, stalemate: 0). */
async function sideValue(engine: CoachEngine, fen: string, nodes: number): Promise<number> {
  const chess = new Chess(fen, { skipValidation: true });
  if (chess.moves().length === 0) return chess.inCheck() ? -100 : 0;
  return pawns((await engine.analyse(fen, nodes, 1))[0]);
}

/** The engine's check of look 2 for the position after a move. */
export async function checkDanger(engine: CoachEngine, p: Picture, nodes = CHECK_NODES): Promise<DangerCheck> {
  if (p.check) return { status: 'check', pieces: [] };
  const fen = p.fenAfter;
  const pieces: PieceCheck[] = [];
  const rules = new Map<string, number>();
  for (const d of p.danger) rules.set(d.square, d.gain);
  for (const c of p.covered) rules.set(c.square, c.gain);
  for (const taker of ['w', 'b'] as Side[]) {
    const world = withTurn(fen, taker);
    const board = new Chess(world, { skipValidation: true });
    // every legal capture of the other side's pieces (not the king), by the square of the piece taken;
    // and every move that takes nothing (and does not make a new queen)
    const byTarget = new Map<string, string[]>();
    const all: string[] = [];
    for (const m of board.moves({ verbose: true })) {
      const uci = m.from + m.to + (m.promotion ?? '');
      all.push(uci);
      if (!m.captured || m.captured === 'k') continue;
      const target = m.isEnPassant() ? m.to[0] + m.from[1] : m.to;
      byTarget.set(target, [...(byTarget.get(target) ?? []), uci]);
    }
    if (!byTarget.size) continue;
    // doing nothing: the other side to move in the same position
    const pass = -(await sideValue(engine, withTurn(fen, taker === 'w' ? 'b' : 'w'), nodes));
    for (const [square, takes] of byTarget) {
      const take = await bestOf(engine, world, takes, nodes);
      const others = all.filter((u) => !takes.includes(u));
      const other = others.length ? await bestOf(engine, world, others, nodes) : null;
      const rule = rules.get(square) ?? 0;
      const overPass = r2(take - pass);
      const overOther = other === null ? null : r2(take - other);
      const full = rule >= 1 ? undefined : bestTake(fen, square, taker, true)?.gain ?? 0;
      pieces.push({ square, rule, overPass, overOther, ...(full === undefined ? {} : { full }), agrees: agreesOn(rule, overPass, overOther, full ?? 0) });
    }
  }
  return { status: pieces.every((x) => x.agrees) ? 'ok' : 'differs', pieces };
}
