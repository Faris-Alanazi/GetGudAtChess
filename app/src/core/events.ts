import type {
  ChanceEvent, GameRecord, GameSummary, LeakCause, LedgerEvent, MoveRecord, Phase, TacticTag, ThreatEvent,
} from '../contracts/types';
import {
  BIG_MISTAKE_LOSS, LEDGER_MIN_LOSS, LOSING, MISTAKE_LOSS, SAFETY_DEPTH_PLIES, SHOT, WINNING,
} from '../contracts/config';
import { load, mateInOneMoves, nullMoveFen, playUci, ROLE, seeGain, winningCaptures } from './board';
import { spotOfMove } from './spots';
import { detectTags, pliesToGain } from './tags';
import { sideAccuracy } from './win';

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];

/**
 * The version of the rules that marks, the ledger, chances and threats are worked out with. It goes up when one of them
 * changes: saved analyses with an older number are then counted again from their saved moves (no engine), so old and new
 * games are counted the same way.
 */
export const EVENTS_VERSION = 15;
const fileRank = (s: string) => [s.charCodeAt(0) - 97, Number(s[1]) - 1];

/** The player's winning chance after a move, whoever made it. */
const playerWinAfter = (m: MoveRecord) => (m.isPlayer ? m.winAfter : 100 - m.winAfter);
const playerWinBefore = (m: MoveRecord) => (m.isPlayer ? m.winBefore : 100 - m.winBefore);

function chanceKind(moves: MoveRecord[], i: number): ChanceEvent['kind'] | null {
  const m = moves[i];
  if (!m.isPlayer) return null;
  const prev = moves[i - 1];
  if (prev && !prev.isPlayer && prev.loss >= MISTAKE_LOSS) return 'punish';
  if (m.secondWin !== undefined && m.winBefore - m.secondWin >= SHOT.gap && m.winBefore >= SHOT.minWin) {
    return 'winning_shot';
  }
  return null;
}

/** Does the line (from fen) end in mate by the side to move within `plies` plies? */
function matesWithin(fen: string, line: string[], plies: number): boolean {
  const chess = load(fen);
  if (!chess) return false;
  for (let i = 0; i < Math.min(plies, line.length); i++) {
    if (!playUci(chess, line[i])) return false;
    if (i % 2 === 0 && chess.isCheckmate()) return true;
  }
  return false;
}

function ledgerCause(m: MoveRecord, isChance: boolean): LeakCause {
  const ref = m.refutation ?? [];
  const Q = m.fenAfter;
  const nf = nullMoveFen(m.fenBefore);
  const threatCaps = nf ? winningCaptures(nf).map((c) => c.uci) : [];
  const threatMates = nf ? mateInOneMoves(nf) : [];
  if (ref.length) {
    if (matesWithin(Q, ref, SAFETY_DEPTH_PLIES)) return 'allowed_mate';
    const board = load(Q);
    const first = board ? playUci(board, ref[0]) : null;
    if (first?.captured && seeGain(Q, ref[0]) >= 2 && !threatCaps.includes(ref[0])) return 'hung_piece';
    const depth = pliesToGain(Q, ref);
    if (depth !== undefined && depth <= SAFETY_DEPTH_PLIES) {
      const tags = detectTags(Q, ref);
      if (tags.some((t) => t !== 'hanging_piece' && t !== 'unclear')) return 'walked_into_tactic';
    }
    if (threatCaps.includes(ref[0]) || threatMates.includes(ref[0])) return 'missed_threat';
  }
  if (isChance) return 'missed_shot';
  if (m.phase === 'endgame') return 'endgame_technique';
  if (m.phase === 'opening') return 'opening_slip';
  if (m.winBefore >= WINNING) return 'conversion_slip';
  return 'quiet_mistake';
}

/** The opponent move in the refutation that captured or mated, else its first move. */
function punisher(fen: string, ref: string[]): { role?: LedgerEvent['punisherRole']; distance?: number } {
  const chess = load(fen);
  if (!chess || ref.length === 0) return {};
  let pick: { piece: string; from: string; to: string } | null = null;
  for (let i = 0; i < ref.length; i++) {
    const mv = playUci(chess, ref[i]);
    if (!mv) break;
    if (i === 0) pick = mv;
    if (i % 2 === 0 && (mv.captured || chess.isCheckmate())) { pick = mv; break; }
  }
  if (!pick) return {};
  const [f1, r1] = fileRank(pick.from);
  const [f2, r2] = fileRank(pick.to);
  return { role: ROLE[pick.piece as keyof typeof ROLE], distance: Math.max(Math.abs(f1 - f2), Math.abs(r1 - r2)) };
}

export function buildEvents(
  game: GameRecord,
  moves: MoveRecord[],
): { ledger: LedgerEvent[]; chances: ChanceEvent[]; threats: ThreatEvent[] } {
  const ledger: LedgerEvent[] = [];
  const chances: ChanceEvent[] = [];
  const threats: ThreatEvent[] = [];
  const base = { gameId: game.id, playedAt: game.playedAt, speed: game.speed };

  const chanceTags = new Map<number, TacticTag[]>();
  moves.forEach((m, i) => {
    const kind = chanceKind(moves, i);
    if (!kind) return;
    const best = m.lines?.[0];
    const tags = best ? detectTags(m.fenBefore, best.pv) : [];
    chanceTags.set(m.ply, tags);
    const found = kind === 'punish' ? m.loss < LEDGER_MIN_LOSS : m.uci === m.bestUci || m.loss < 2;
    const ev: ChanceEvent = {
      ...base, id: `${game.id}:${m.ply}:chance`, ply: m.ply, kind, found, tags,
      bestIsForcing: m.bestIsForcing ?? false, timeSpent: m.timeSpent, clockState: m.clockState,
    };
    if (best?.mate !== undefined && best.mate > 0) ev.mateIn = best.mate;
    chances.push(ev);
  });

  moves.forEach((m, i) => {
    if (!m.isPlayer) return;
    // threats created by the opponent's previous move
    const prev = moves[i - 1];
    if (prev && !prev.isPlayer) {
      const nf = nullMoveFen(m.fenBefore);
      if (nf) {
        let threat: ThreatEvent['threat'] | null = null;
        if (mateInOneMoves(nf).length > 0) threat = 'mate';
        else {
          const earlier = new Set(winningCaptures(prev.fenBefore).map((c) => c.uci));
          if (winningCaptures(nf).some((c) => !earlier.has(c.uci))) threat = 'capture';
        }
        if (threat) {
          threats.push({
            ...base, id: `${game.id}:${m.ply}:threat`, ply: m.ply, threat,
            handled: m.loss < MISTAKE_LOSS, clockState: m.clockState,
          });
        }
      }
    }

    if (m.loss < LEDGER_MIN_LOSS) return;
    const isChance = chanceTags.has(m.ply);
    const cause = ledgerCause(m, isChance);
    const ref = m.refutation ?? [];
    const tags =
      cause === 'missed_shot' ? chanceTags.get(m.ply) ?? [] : ref.length ? detectTags(m.fenAfter, ref) : [];
    const p = punisher(m.fenAfter, ref);
    const next = moves[i + 1];
    const laterPlayer = moves.slice(i + 1).filter((x) => x.isPlayer).slice(0, 3);
    const ev: LedgerEvent = {
      ...base, id: `${game.id}:${m.ply}`, ply: m.ply, cause, spot: spotOfMove(m), tags, phase: m.phase, clockState: m.clockState,
      cost: m.loss, fenBefore: m.fenBefore, playedSan: m.san, playedUci: m.uci,
      bestSan: m.bestSan, bestUci: m.bestUci, refutation: m.refutation, timeSpent: m.timeSpent,
      punisherRole: p.role, punisherDistance: p.distance,
      depthPlies: ref.length ? pliesToGain(m.fenAfter, ref) : undefined,
      bestIsForcing: m.bestIsForcing,
      unpunished: next ? next.loss >= MISTAKE_LOSS : undefined,
      followedByAnother: laterPlayer.some((x) => x.loss >= MISTAKE_LOSS),
    };
    ledger.push(ev);
  });

  return { ledger, chances, threats };
}

function startSquaresOccupied(fen: string, white: boolean): number {
  const chess = load(fen);
  if (!chess) return 0;
  const c = white ? 'w' : 'b';
  const r = white ? '1' : '8';
  const spots: [string, string][] = [['b' + r, 'n'], ['g' + r, 'n'], ['c' + r, 'b'], ['f' + r, 'b']];
  return spots.filter(([s, t]) => {
    const p = chess.get(s as never);
    return !!p && p.color === c && p.type === t;
  }).length;
}

export function summarise(game: GameRecord, moves: MoveRecord[], ledger: LedgerEvent[]): GameSummary {
  const mine = moves.filter((m) => m.isPlayer);
  const white = game.playerColor === 'white';
  const accuracyByPhase: GameSummary['accuracyByPhase'] = {};
  const movesByPhase: GameSummary['movesByPhase'] = {};
  for (const ph of PHASES) {
    const a = sideAccuracy(moves, 'player', ph);
    if (a !== undefined) accuracyByPhase[ph] = a;
    const n = mine.filter((m) => m.phase === ph).length;
    if (n) movesByPhase[ph] = n;
  }

  const w12 = moves.find((m) => m.color === 'white' && m.moveNumber === 12);
  const after10 = mine.find((m) => m.moveNumber === 10) ?? mine[mine.length - 1];
  const developedBy10 = after10 ? 4 - startSquaresOccupied(after10.fenAfter, white) : 0;
  const castled = mine.find((m) => m.san.startsWith('O-O'));

  let earlyQueenMoves = 0;
  let samePieceTwice = 0;
  const movedSquares = new Set<string>();
  for (const m of moves) {
    if (m.moveNumber > 8) break;
    const from = m.uci.slice(0, 2);
    const to = m.uci.slice(2, 4);
    if (!m.isPlayer) { movedSquares.delete(to); continue; }
    if (m.san.startsWith('Q')) earlyQueenMoves++;
    if (m.san.startsWith('O-O')) { movedSquares.add(to); continue; }
    if (movedSquares.has(from)) samePieceTwice++;
    movedSquares.delete(from);
    movedSquares.add(to);
  }

  const clockAt = (n: number) => mine.find((m) => m.moveNumber === n)?.clockAfter;
  const wins = moves.length ? [playerWinBefore(moves[0]), ...moves.map(playerWinAfter)] : [50];
  const maxWin = Math.max(...wins);
  const minWin = Math.min(...wins);
  const big = moves.find((m) => m.loss >= BIG_MISTAKE_LOSS);

  let decidingEventId: string | undefined;
  if (game.result !== 'win' && ledger.length) {
    decidingEventId = ledger.reduce((a, b) => (b.cost > a.cost ? b : a)).id;
  }

  const mateChances: GameSummary['mateChances'] = { in1: [0, 0], in2: [0, 0], in3: [0, 0] };
  for (const m of mine) {
    const best = m.lines?.[0];
    if (!best || best.mate === undefined || best.mate < 1 || best.mate > 3) continue;
    const key = (`in${best.mate}`) as 'in1' | 'in2' | 'in3';
    const found = m.uci === best.uci || m.loss < 2;
    mateChances[key] = [mateChances[key][0] + (found ? 1 : 0), mateChances[key][1] + 1];
  }

  const firstEnd = moves.find((m) => m.phase === 'endgame');
  const lastMine = mine[mine.length - 1];

  return {
    accuracy: sideAccuracy(moves, 'player') ?? 0,
    accuracyByPhase,
    playerMoves: mine.length,
    movesByPhase,
    winAtMove12: w12 ? (white ? w12.whiteWinAfter : 100 - w12.whiteWinAfter) : undefined,
    developedBy10,
    castledByMove: castled?.moveNumber,
    earlyQueenMoves,
    samePieceTwice,
    lowClock: mine.some((m) => m.clockState === 'low' || m.clockState === 'panic'),
    panicClock: mine.some((m) => m.clockState === 'panic'),
    clockAtMove: { m10: clockAt(10), m20: clockAt(20), m30: clockAt(30) },
    maxWin,
    minWin,
    reachedWinning: mine.some((m) => m.winBefore >= WINNING && m.clockState !== 'panic'),
    reachedLosing: minWin <= LOSING,
    firstBigMistakeBy: big ? (big.isPlayer ? 'player' : 'opponent') : undefined,
    decidingEventId,
    mateChances,
    matesAllowed: ledger.filter((e) => e.cause === 'allowed_mate').length,
    endgameReached: !!firstEnd,
    endgameEntryWin: firstEnd ? playerWinBefore(firstEnd) : undefined,
    stalemateWhileWinning: game.termination === 'stalemate' && !!lastMine && lastMine.winBefore >= WINNING,
  };
}
