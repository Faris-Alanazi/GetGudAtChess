// "Is this move safe?" rounds, made from his own games. Not safe: a move he played that lost at least 15 points of winning
// chance because of the reply. Safe: a move he played that lost under 3 points and looks just as risky, so that a
// look at the surface does not give the answer away (without that, "it can be taken" alone was right 7 times in 10).
// A round is only used when the engine is certain: a fresh look at 1,000,000 positions or more before and after the move,
// two looks that agree, every punishing reply known, and a line that shows the point within six moves. And what he loses
// must be the reason: a move that let a free piece get away missed a chance, it was not unsafe; and a piece he gets
// something for later on is not simply lost. The line must also be clear to a player: it leaves no "but I take back" open.
// Pure: the engine is asked by server/vision/safe.ts, this file says which moves to ask about and judges what it says.
import { Chess, type Move, type PieceSymbol } from 'chess.js';
import { WIN } from '../contracts/config';
import type { EngineLine, GameAnalysis, GameRecord, SpotId } from '../contracts/types';
import { load, playUci, valueOf } from '../core/board';
import { winPercent } from '../core/win';
import { isUnsafe } from './ideas';
import type { SafeRound } from './types';

/** The checked rounds (one small file per position, also for the ones that turned out not to be certain). */
export const SAFE_ROUNDS = 'safe_rounds';
/** Raised when the rules change: everything is then checked again. */
export const SAFE_VERSION = 5;

export const SAFE = {
  /** A move that loses this much is not safe; under `safeUnder` it is safe; in between it is never asked. */
  notSafeFrom: 15, safeUnder: 3,
  /** Replies this close to the best punishment count as the best. Another one punishes it too when it still costs `alsoFrom` and half as much as the best. */
  replyWithin: 5, alsoFrom: 10,
  /** Two looks at the same position may differ this much. */
  agree: 5,
  /** The most moves (both sides together) a line may need to show its point, how long a loss must stand after it, and how
   *  far the line is followed: near its end an engine's line is only a guess. */
  lineMoves: 6, stands: 4, follow: 10,
  /** A move that cost `big` or more must show at least `bigLoss` pawns' worth lost, or checkmate: one pawn does not explain it. */
  big: 30, bigLoss: 2,
  /** Three pawns' worth gone for good is point enough, whatever falls after it; a pawn alone must fall within `pawnBy` moves. */
  piece: 3, pawnBy: 3,
  /** What he loses, priced from where he stood, may be this many times what the move costs. More than that: he gets
   *  something for it that the line does not show (measured: fair rounds end at 1.3 times, the wrong one stood at 3.3). */
  fits: 2,
} as const;

/** One position the engine has looked at: the round when it is certain, or why it is not used. */
export interface SafeCheck {
  id: string;
  version: number;
  checkedAt: number;
  round?: SafeRound;
  why?: string;
}

// ----- what a move looks like -----

export interface Glance {
  piece: PieceSymbol;
  /** Worth of what it takes (0: nothing). */
  takes: number;
  check: boolean;
  /** It lands where one of theirs could take it; by something worth less; one of his own protects it there. */
  attacked: boolean;
  byLess: boolean;
  guarded: boolean;
  attackers: number;
  guards: number;
  /** His other pieces one of theirs attacks after the move, and how many of those nothing protects or something worth less attacks. */
  loose: number;
  hanging: number;
}

/** What can be seen of a move without thinking ahead. Null for a move that cannot be played or that ends the game. */
export function glance(fen: string, uci: string): Glance | null {
  const c = load(fen);
  const m = c && playUci(c, uci);
  if (!c || !m || c.isGameOver()) return null;
  const me = m.color;
  const them = me === 'w' ? 'b' : 'w';
  const worth = (sq: string) => valueOf(c.get(sq as Move['to'])!.type);
  const attackers = c.attackers(m.to, them);
  const guards = c.attackers(m.to, me);
  let loose = 0;
  let hanging = 0;
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== me || p.type === 'k' || p.square === m.to) continue;
    const by = c.attackers(p.square, them);
    if (!by.length) continue;
    loose++;
    if (!c.attackers(p.square, me).length || by.some((sq) => worth(sq) < valueOf(p.type))) hanging++;
  }
  return {
    piece: m.promotion ?? m.piece, takes: m.captured ? valueOf(m.captured) : 0, check: c.inCheck(),
    attacked: attackers.length > 0, byLess: attackers.some((sq) => worth(sq) < valueOf(m.promotion ?? m.piece)), guarded: guards.length > 0,
    attackers: attackers.length, guards: guards.length, loose, hanging,
  };
}

export interface Candidate {
  gameId: string;
  ply: number;
  fen: string;
  uci: string;
  san: string;
  /** Winning chance it lost in the game's analysis. */
  cost: number;
  spot?: SpotId;
  moveNumber: number;
  winBefore: number;
  playedAt: number;
  glance: Glance;
}
export const roundId = (c: Pick<Candidate, 'gameId' | 'ply'>): string => `safe:${c.gameId}:${c.ply}`;

/** Only the rounds whose game is there: "You played this move in your game" must be true, and the way to that game must work. */
export function ofGames(rounds: SafeRound[], games: Pick<GameRecord, 'id'>[]): SafeRound[] {
  const there = new Set(games.map((g) => g.id));
  return rounds.filter((r) => there.has(r.gameId));
}

/** The moves of one of his games a round can be made of. Nothing where he had no real choice or the game was decided. */
export function candidatesOf(g: GameRecord, a: GameAnalysis): { bad: Candidate[]; fine: Candidate[] } {
  const costly = new Map(a.ledger.map((e) => [e.ply, e]));
  const bad: Candidate[] = [];
  const fine: Candidate[] = [];
  for (const m of a.moves) {
    if (!m.isPlayer || m.decided) continue;
    const e = costly.get(m.ply);
    const isBad = !!e?.spot && isUnsafe(e.spot) && e.cost >= SAFE.notSafeFrom;
    if (!isBad && (e || m.loss >= SAFE.safeUnder)) continue;
    if ((load(m.fenBefore)?.moves().length ?? 0) < 3) continue;
    const look = glance(m.fenBefore, m.uci);
    if (!look) continue;
    (isBad ? bad : fine).push({
      gameId: g.id, ply: m.ply, fen: m.fenBefore, uci: m.uci, san: m.san, cost: isBad ? e.cost : m.loss, ...(isBad ? { spot: e.spot } : {}),
      moveNumber: m.moveNumber, winBefore: m.winBefore, playedAt: g.playedAt, glance: look,
    });
  }
  return { bad, fine };
}

/** The signs of danger both moves of a pair must share: takes something or not, can be taken there, something else open, a check. */
export function signs(g: Glance): string {
  const there = !g.attacked ? 'free' : g.byLess ? 'by less' : g.guarded ? 'guarded' : 'open';
  return [g.takes ? 'takes' : 'moves', there, g.hanging ? 'hanging' : g.loose ? 'attacked' : 'calm', g.check ? 'check' : ''].join('/');
}

/** How different two moves with the same signs look (0: the same). */
export function alike(a: Candidate, b: Candidate): number {
  const x = a.glance;
  const y = b.glance;
  return (x.piece === y.piece ? 0 : 3)
    + Math.abs(a.moveNumber - b.moveNumber) / 6 + Math.abs(a.winBefore - b.winBefore) / 15
    + 1.5 * Math.abs(x.loose - y.loose) + 0.7 * Math.abs(x.takes - y.takes) + Math.abs(x.attackers - y.attackers) + Math.abs(x.guards - y.guards);
}

/** The safe moves that look most like one that was not safe, the nearest first. */
export function partnersFor(bad: Candidate, fine: Candidate[], used: Set<string>): Candidate[] {
  const wanted = signs(bad.glance);
  return fine.filter((c) => !used.has(roundId(c)) && signs(c.glance) === wanted)
    .map((c) => ({ c, d: alike(bad, c) }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.c);
}

// ----- the line that shows the point -----

/** His material minus theirs, in pawns. */
function balance(c: Chess, me: 'w' | 'b'): number {
  let sum = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k') sum += (p.color === me ? 1 : -1) * valueOf(p.type);
  return sum;
}

interface Step { k: number; now: number; took: boolean; mate: boolean; mine: boolean }

/** The count after every move of a line, against `start`, as far as it can be played or until checkmate. */
function walk(c: Chess, me: 'w' | 'b', start: number, line: string[]): Step[] {
  const at: Step[] = [];
  for (const u of line) {
    const m = playUci(c, u);
    if (!m) break;
    at.push({ k: at.length, now: balance(c, me) - start, took: !!m.captured, mate: c.isCheckmate(), mine: m.color === me });
    if (at[at.length - 1].mate) break;
  }
  return at;
}
/** Between two takes of one trade the count says nothing: the steps where it does. */
const settled = (at: Step[]): Step[] => at.filter((x) => x.k < SAFE.follow && !(x.took && at[x.k + 1]?.took));

/** What the best move would have won him, in pawns, once the trades of its line are over (Infinity: checkmate). */
function wonBy(fen: string, best: EngineLine): number {
  if (best.mate !== undefined && best.mate > 0) return Infinity;
  const c = load(fen);
  if (!c) return 0;
  const me = c.turn();
  const last = settled(walk(c, me, balance(c, me), best.pv.slice(0, SAFE.follow + 1))).at(-1);
  return Math.max(0, last?.now ?? 0);
}

/** What he has lost at the end of the line that shows the point, in pawns (Infinity: he is checkmated). */
function lostBy(fen: string, uci: string, line: string[]): number {
  const c = load(fen);
  if (!c) return 0;
  const me = c.turn();
  const last = walk(c, me, balance(c, me), [uci, ...line]).at(-1);
  return !last ? 0 : last.mate && !last.mine ? Infinity : Math.max(0, -last.now);
}

/** What losing that many pawns costs from a winning chance of `win`, in points of winning chance. */
function priceOf(win: number, pawns: number): number {
  const from = Math.min(99, Math.max(1, win));
  return from - winPercent(Math.log(from / (100 - from)) / WIN.k - 100 * pawns);
}

/**
 * The part of the line after a move that shows the point, or null when six moves do not show it.
 * 'loses': he is checkmated, or he stands behind by what the move really costs (to within a pawn) for the next two moves of
 * each side, and never gets everything back; once a piece is gone for good the line stops there. 'holds': everything they
 * took is back. Between two takes of one trade the count says nothing, so a trade is always shown to its end, and one that
 * comes later does not undo the point.
 */
export function pointOf(fen: string, uci: string, line: string[], what: 'loses' | 'holds'): string[] | null {
  const c = load(fen);
  if (!c) return null;
  const me = c.turn();
  const start = balance(c, me);
  if (!playUci(c, uci)) return null;
  // one move more than is judged: it says whether the last one stands in the middle of a trade
  const at = walk(c, me, start, line.slice(0, SAFE.follow + 1));
  const over = at.at(-1);
  if (over?.mate) {
    if (over.mine !== (what === 'holds')) return null;
    if (at.length <= SAFE.lineMoves) return line.slice(0, at.length);
  }
  const quiet = (k: number) => !at[k + 1]?.took;
  const judged = settled(at);
  const ends = judged.filter((x) => x.k < SAFE.lineMoves).map(({ k, now }) => {
    const later = judged.filter((x) => x.k >= k);
    const counts = later.map((x) => x.now);
    const soon = Math.max(...later.filter((x) => x.k <= k + SAFE.stands).map((x) => x.now));
    return { k, now, soon, best: Math.max(...counts), worst: Math.min(...counts) };
  });
  // for a safe move a pawn given for good play later on is no loss; a piece is
  let good = ends.filter((e) => (what === 'loses' ? e.best <= -1 && e.now >= e.soon - 1 : e.now >= 0 && e.worst >= -1));
  if (what === 'loses') {
    const whole = Math.min(...good.map((e) => e.soon));
    good = good.filter((e) => e.soon <= Math.max(whole + 1, -SAFE.piece));
  }
  const end = good.find((e) => quiet(e.k)) ?? good[0];
  return end ? line.slice(0, end.k + 1) : null;
}

/** Does the line leave a "but then I take back" open? That is a take which `who` could answer on the same square, while the
 *  line ends there or goes on with something else. Right for the engine, but no player would see why. */
function openTake(fen: string, uci: string, line: string[], who: 'he' | 'they'): boolean {
  const c = load(fen);
  const first = c && playUci(c, uci);
  if (!c || !first) return false;
  return line.some((u, k) => {
    const m = playUci(c, u);
    const asks = (c.turn() === first.color) === (who === 'he');
    return !!m?.captured && asks && line[k + 1]?.slice(2, 4) !== m.to && c.moves({ verbose: true }).some((x) => x.captured && x.to === m.to);
  });
}

/** What they would most like to try after his move: take the biggest piece they can, with their smallest. Null when they can take nothing. */
export function tempting(fen: string, uci: string): string | null {
  const c = load(fen);
  if (!c || !playUci(c, uci)) return null;
  const takes = c.moves({ verbose: true }).filter((m) => m.captured);
  takes.sort((a, b) => valueOf(b.captured!) - valueOf(a.captured!) || valueOf(a.piece) - valueOf(b.piece) || (a.lan < b.lan ? -1 : 1));
  return takes.length ? takes[0].lan : null;
}

// ----- what the engine says -----

const round1 = (x: number) => Math.round(x * 10) / 10;

export interface BadLooks {
  /** The best move he had, and his winning chance with it. */
  before: EngineLine;
  /** Their best reply, from a look that follows one line only. */
  best: EngineLine;
  /** Their best replies, from a look at `asked` lines: together they must hold every reply that punishes the move. */
  replies: EngineLine[];
  asked: number;
}

/** The round of a move that was not safe, or why it is not used. */
export function judgeNotSafe(c: Candidate, look: BadLooks): SafeRound | string {
  const costOf = (l: EngineLine) => look.before.win - (100 - l.win);
  const cost = costOf(look.best);
  if (cost < SAFE.notSafeFrom) return 'it costs less on a closer look';
  const top = look.replies[0];
  if (!top || Math.abs(top.win - look.best.win) > SAFE.agree) return 'the two looks do not agree';
  if (look.replies.length >= look.asked && costOf(look.replies[look.replies.length - 1]) >= SAFE.alsoFrom) return 'too many replies punish it';
  const punish = look.replies.filter((l) => costOf(l) >= Math.max(SAFE.alsoFrom, costOf(top) / 2));
  const replies = punish.filter((l) => l.win >= top.win - SAFE.replyWithin && costOf(l) >= SAFE.notSafeFrom).map((l) => l.uci);
  const line = pointOf(c.fen, c.uci, look.best.pv, 'loses');
  if (!line) return 'the point does not show within six moves';
  if (!replies.includes(line[0])) return 'the two looks do not agree';
  const lost = lostBy(c.fen, c.uci, line);
  if (lost < wonBy(c.fen, look.before) / 2) return 'he missed more than he lost';
  if (cost >= SAFE.big && lost < SAFE.bigLoss) return 'what he loses does not explain what it costs';
  if (priceOf(look.before.win, lost) > SAFE.fits * cost) return 'he gets something for what he loses';
  if (lost < 2 && line.length > SAFE.pawnBy) return 'only a pawn falls, and late';
  if (openTake(c.fen, c.uci, line, 'he')) return 'he could take back, and the line does not say why not';
  const also = punish.map((l) => l.uci).filter((u) => !replies.includes(u));
  return {
    id: roundId(c), gameId: c.gameId, ply: c.ply, fen: c.fen, uci: c.uci, san: c.san, safe: false, mine: true,
    replies, ...(also.length ? { also } : {}), line, cost: round1(cost), ...(c.spot ? { spot: c.spot } : {}),
  };
}

export interface FineLooks {
  before: number;
  best: EngineLine;
  /** Their most tempting try (tempting()), or their best reply when they can take nothing. */
  tried: EngineLine;
}

/** The round of a safe move that looks like one of kind `spot`, or why it is not used. */
export function judgeSafe(c: Candidate, look: FineLooks, spot: SpotId | undefined): SafeRound | string {
  const cost = look.before - (100 - look.best.win);
  if (cost >= SAFE.safeUnder) return 'it costs more on a closer look';
  if (look.tried.win - look.best.win > SAFE.safeUnder) return 'the two looks do not agree';
  const line = pointOf(c.fen, c.uci, look.tried.pv, 'holds');
  if (!line) return 'it does not show within six moves that it is safe';
  if (openTake(c.fen, c.uci, line, 'they')) return 'they could take once more, and the line does not say why not';
  return {
    id: roundId(c), gameId: c.gameId, ply: c.ply, fen: c.fen, uci: c.uci, san: c.san, safe: true, mine: true,
    replies: [], line, cost: round1(Math.max(0, cost)), ...(spot ? { spot } : {}),
  };
}
