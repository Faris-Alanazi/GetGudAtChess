// "Win it": his own games that were won and got away, played on from the turn where the win was still there; the stalemates
// he gave while winning; and the basic mates. This file says which ones there are, when each comes back, and what the judge
// says while he plays. Pure: the server makes the engine's second look at every position (server/vision/winJob.ts, so
// "you were clearly winning here" is certain before it is ever said), and the page plays the games (ui/winit).
import { DECIDED, WINNING } from '../contracts/config';
import type { Color, DrawKind, GameAnalysis, GameRecord } from '../contracts/types';
import { load, playUci } from '../core/board';
import { drawByRule } from '../core/drawn';
import { slippedWin } from '../eval/losses';
import { dayStart, isDue } from './memory';

/** Saved results, and the engine's second look at every won position (one small file per game each). */
export const WIN_RESULTS = 'win_results';
export const WIN_CHECKS = 'win_checks';
/** Raised when the rule for the position or the search size changes: everything is then looked at again. */
export const WIN_VERSION = 1;

export const WINIT = {
  /** Clearly winning, at the engine's second look: only then a game is offered. */
  sure: WINNING,
  /** Under this the win is gone, and the game stops. */
  gone: 60,
  /** Decided: he may end the game with "That's enough", after this many moves of his own and twice in a row. */
  enough: DECIDED.high, enoughMoves: 5,
  /** Days until it comes back: won, won with a move taken back, not won. */
  wonDays: 30, helpedDays: 7, lostDays: 1,
  /** How many of his turns the judge looks back for the move that let the win go. */
  lookBack: 8,
} as const;

// ----- which games -----

/** The turn in one of his games to play on from. */
export interface WinSpot {
  gameId: string;
  ply: number;
  /** The position at this turn: he is to move. */
  fen: string;
  color: Color;
  moveNumber: number;
  /** His winning chance there, by the game's analysis. */
  chance: number;
  /** The move he played here gave stalemate. */
  stalemate: boolean;
}

/** The last turn he was still clearly winning, in a game he did not win. Null: there is none. */
export function spotOf(g: GameRecord, a: GameAnalysis): WinSpot | null {
  if (g.result === 'win') return null;
  const mine = a.moves.filter((m) => m.isPlayer).sort((x, y) => x.ply - y.ply);
  const lastPly = Math.max(0, ...a.moves.map((m) => m.ply));
  const final = mine.at(-1);
  const stalemate = g.termination === 'stalemate' && !!final && final.ply === lastPly && final.winBefore >= WINIT.sure;
  const slip = stalemate ? final : slippedWin(g, a);
  if (!slip) return null;
  const at = mine.filter((m) => m.ply <= slip.ply && m.winBefore >= WINIT.sure).at(-1);
  return at ? { gameId: g.id, ply: at.ply, fen: at.fenBefore, color: g.playerColor, moveNumber: at.moveNumber, chance: at.winBefore, stalemate } : null;
}

/** The engine's second look at a won position. */
export interface WinCheck {
  /** The game's id. */
  id: string;
  version: number;
  checkedAt: number;
  ply: number;
  /** His winning chance there. */
  win: number;
}
export const isChecked = (s: WinSpot, c: WinCheck | undefined): c is WinCheck => !!c && c.version === WIN_VERSION && c.ply === s.ply;

export type Mate = 'queen' | 'rook' | 'rooks';
export const MATES: Mate[] = ['queen', 'rooks', 'rook'];

/** Something to win. */
export interface WinTask {
  /** "game:<game id>", "stalemate:<game id>", "mate:queen". */
  id: string;
  kind: 'game' | 'stalemate' | 'mate';
  fen: string;
  color: Color;
  gameId?: string;
  ply?: number;
  moveNumber?: number;
  /** His winning chance at the start, by the engine's second look. */
  chance?: number;
  mate?: Mate;
}

/** His games to win again, the newest first, and how many still wait for the engine's second look. */
export function tasksOf(games: GameRecord[], analyses: Record<string, GameAnalysis>, checks: WinCheck[]): { tasks: WinTask[]; waiting: number } {
  const have = new Map(checks.map((c) => [c.id, c]));
  const tasks: WinTask[] = [];
  let waiting = 0;
  for (const g of [...games].sort((x, y) => y.playedAt - x.playedAt)) {
    const a = analyses[g.id];
    const s = a?.moves?.length ? spotOf(g, a) : null;
    if (!s) continue;
    const c = have.get(g.id);
    if (!isChecked(s, c)) { waiting++; continue; }
    if (c.win < WINIT.sure) continue;
    const kind = s.stalemate ? 'stalemate' : 'game';
    tasks.push({ id: `${kind}:${g.id}`, kind, fen: s.fen, color: s.color, gameId: g.id, ply: s.ply, moveNumber: s.moveNumber, chance: c.win });
  }
  return { tasks, waiting };
}

// ----- what he did, and when it comes back -----

export interface WinResult {
  /** The task and the time he began: one record per try, written again when he takes a move back and goes on. */
  id: string;
  task: string;
  at: number;
  won: boolean;
  /** Won by mate, or ended by him when it was decided; the win was gone; or a draw by rule. */
  how: 'mate' | 'enough' | 'gone' | 'mated' | DrawKind;
  /** The moves he made from the start to the end (without the ones taken back), and how often he took one back. */
  moves: number;
  takebacks: number;
}

export interface WinState { last?: WinResult; backAt?: number; /** it can be offered now */ open: boolean }

/** Where a task stands: a won one leaves for a month, a lost one until tomorrow. */
export function stateOf(task: Pick<WinTask, 'id'>, results: WinResult[], now: number): WinState {
  let last: WinResult | undefined;
  for (const r of results) if (r.task === task.id && (!last || r.at >= last.at)) last = r;
  if (!last) return { open: true };
  const days = !last.won ? WINIT.lostDays : last.takebacks ? WINIT.helpedDays : WINIT.wonDays;
  const backAt = dayStart(last.at, days);
  return { last, backAt, open: isDue(backAt, now) };
}

export interface Listed { task: WinTask; state: WinState }

/**
 * The order on the page: a lost one that is back, then those he never tried (`tasks` come newest first), then a won one
 * after its month, and last what he lost today. The won ones that still rest stand apart, the first to come back first.
 */
export function listOf(tasks: WinTask[], results: WinResult[], now: number): { list: Listed[]; resting: Listed[] } {
  const all = tasks.map((task) => ({ task, state: stateOf(task, results, now) }));
  const rank = ({ last, open }: WinState) => (!last ? 1 : !open ? 3 : last.won ? 2 : 0);
  const list = all.filter((x) => x.state.open || !x.state.last?.won)
    .sort((x, y) => rank(x.state) - rank(y.state) || (x.state.last?.at ?? 0) - (y.state.last?.at ?? 0));
  const resting = all.filter((x) => !x.state.open && x.state.last?.won).sort((x, y) => x.state.backAt! - y.state.backAt!);
  return { list, resting };
}

/** The one to play now; null when nothing is left for today. */
export function nextTask(tasks: WinTask[], results: WinResult[], now: number): WinTask | null {
  const first = listOf(tasks, results, now).list[0];
  return first?.state.open ? first.task : null;
}

/** The fewest moves he has needed for a mate, without a move taken back. Null: not mated yet. */
export function bestOf(taskId: string, results: WinResult[]): number | null {
  const all = results.filter((r) => r.task === taskId && r.won && r.how === 'mate' && !r.takebacks).map((r) => r.moves);
  return all.length ? Math.min(...all) : null;
}

// ----- while he plays -----

/** One move of the game he plays on, with the position after it. */
export interface WinStep { uci: string; san: string; fen: string }

/** Moves as steps; it stops at the first that cannot be played. */
export function stepsFrom(startFen: string, ucis: string[]): WinStep[] {
  const c = load(startFen);
  const out: WinStep[] = [];
  for (const uci of c ? ucis : []) {
    const m = playUci(c!, uci);
    if (!m) break;
    out.push({ uci, san: m.san, fen: c!.fen() });
  }
  return out;
}

/** How the game has ended by itself: a mate, or a draw by the rules. Null: it goes on. */
export function endOf(startFen: string, steps: WinStep[], color: Color): { won: boolean; how: 'mate' | 'mated' | DrawKind } | null {
  const last = steps.at(-1);
  const c = last && load(last.fen);
  if (!last || !c) return null;
  if (c.isCheckmate()) return (c.turn() === 'w') === (color === 'white') ? { won: false, how: 'mated' } : { won: true, how: 'mate' };
  const draw = drawByRule(steps.map((s, i) => ({ fenBefore: i ? steps[i - 1].fen : startFen, fenAfter: s.fen })));
  return draw ? { won: false, how: draw } : null;
}

/** "That's enough": the engine called it decided after his last two moves, and he has played some moves himself. `after`: his chance after each of his moves. */
export function enough(after: number[]): boolean {
  return after.length >= WINIT.enoughMoves && after.slice(-2).every((w) => w >= WINIT.enough);
}

export interface Slip { /** which of his turns */ turn: number; before: number; after: number }

/**
 * The move that let the win go: the biggest drop since the last turn he was clearly winning. `turns` are the positions at
 * his turns, `end` his chance now; `look` asks the engine for his chance in one of them (it is only asked as far back as needed).
 */
export async function findSlip(turns: string[], end: number, look: (fen: string) => Promise<number>): Promise<Slip> {
  const before: number[] = [];
  let first = turns.length - 1;
  for (; ; first--) {
    before[first] = await look(turns[first]);
    if (before[first] >= WINIT.sure || first === 0 || turns.length - first >= WINIT.lookBack) break;
  }
  const after = (i: number) => (i + 1 < turns.length ? before[i + 1] : end);
  let turn = first;
  for (let i = first + 1; i < turns.length; i++) if (before[i] - after(i) > before[turn] - after(turn)) turn = i;
  return { turn, before: before[turn], after: after(turn) };
}

// ----- the basic mates -----

const PIECES: Record<Mate, string[]> = { queen: ['Q'], rook: ['R'], rooks: ['R', 'R'] };
const square = (file: number, rank: number) => rank * 8 + file;

/** A new start for a basic mate: the bare king in the middle, his own pieces on his side of the board, White to move. */
export function mateStart(mate: Mate, rng: () => number): string {
  const pick = (from: number, to: number) => from + Math.floor(rng() * (to - from + 1));
  for (;;) {
    const men: [string, number][] = [['k', square(pick(3, 4), pick(3, 4))], ['K', square(pick(0, 7), pick(0, 1))]];
    for (const p of PIECES[mate]) men.push([p, square(pick(0, 7), pick(0, 2))]);
    const at = new Map(men.map(([p, s]) => [s, p]));
    if (at.size < men.length) continue;
    const rows = [7, 6, 5, 4, 3, 2, 1, 0].map((rank) => {
      let row = '';
      let gap = 0;
      for (let file = 0; file < 8; file++) {
        const p = at.get(square(file, rank));
        if (p) { row += `${gap || ''}${p}`; gap = 0; } else gap++;
      }
      return row + (gap || '');
    });
    const fen = `${rows.join('/')} w - - 0 1`;
    const theirs = load(fen.replace(' w ', ' b '));
    // no check on the bare king (it could not be White's move then), nothing it could take, and no mate at once
    if (!theirs || theirs.inCheck() || theirs.moves({ verbose: true }).some((m) => m.captured)) continue;
    if (load(fen)!.moves().some((m) => m.endsWith('#'))) continue;
    return fen;
  }
}
