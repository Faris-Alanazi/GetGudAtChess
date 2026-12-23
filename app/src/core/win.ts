import type { MoveLabel, MoveRecord, Phase } from '../contracts/types';
import { ACCURACY_LOST, ACCURACY_SCALE, LABELS, WIN } from '../contracts/config';

/**
 * Winning chance (0..100) for the side to move, from an engine score.
 * A mate counts as +-WIN.cpCap. `mate === 0` means the side to move is already mated.
 */
export function winPercent(cp?: number, mate?: number): number {
  let score: number;
  if (mate !== undefined) score = mate > 0 ? WIN.cpCap : -WIN.cpCap;
  else if (cp !== undefined) score = Math.max(-WIN.cpCap, Math.min(WIN.cpCap, cp));
  else return 50;
  return 50 + 50 * (2 / (1 + Math.exp(-WIN.k * score)) - 1);
}

/** How many moves of a mate count in its value: a mate further away is worth no less than this. */
const MATE_COUNT = 100;

/**
 * Mate-aware value (0..100) of one engine line for the side to move, for MARKS only.
 * A mate in n for the side to move is 100 - 2 * min(n, 100) / 100 (mate in 1 = 99.98, mate in 100 = 98.0); a mate
 * against it is 2 * min(n, 100) / 100, and 0 when it is already mated. So every mate lies above "+10 pawns" (97.5)
 * or below "-10" (2.5), and a shorter mate beats a longer one. Without a mate it is exactly winPercent, cap and all.
 * Accuracy never uses this: it stays on the capped scale (see moveAccuracy).
 */
export function lineValue(line: { cp?: number; mate?: number }): number {
  const { mate } = line;
  if (mate === undefined) return winPercent(line.cp);
  if (mate === 0) return 0;
  const n = Math.min(Math.abs(mate), MATE_COUNT);
  return mate > 0 ? 100 - (2 * n) / 100 : (2 * n) / 100;
}

/**
 * The engine's score in pawns that goes with a winning chance: the reverse of winPercent.
 * +1.0 means ahead by about one pawn. It never goes past +-10 (a decided game, or a forced mate).
 */
export function scoreFromWin(win: number): number {
  const w = Math.max(0.0001, Math.min(0.9999, win / 100));
  const pawns = Math.log(w / (1 - w)) / WIN.k / 100;
  const cap = WIN.cpCap / 100;
  return Math.max(-cap, Math.min(cap, pawns));
}

/** A score for reading: "+2.1", "−0.4", "0.0", and at the limit "+10 or more" ("+10+" when short). */
export function formatScore(pawns: number, opts: { short?: boolean } = {}): string {
  const cap = WIN.cpCap / 100;
  const abs = Math.abs(pawns);
  const sign = abs < 0.05 ? '' : pawns > 0 ? '+' : '−';
  if (abs >= cap - 0.05) return `${sign}${cap}${opts.short ? '+' : ' or more'}`;
  return `${sign}${abs.toFixed(1)}`;
}

/**
 * Accuracy of one move from the winning-chance points it lost.
 * Accuracy always uses the CAPPED winning chance (winPercent): a forced mate counts as the +-10 pawn ceiling, which
 * is what Lichess does and what the curve (ACCURACY_SCALE) was fitted on. Never feed lineValue into accuracy:
 * that is only for marks.
 */
export function moveAccuracy(loss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669 + 1;
  return Math.max(0, Math.min(100, a));
}

/**
 * The plain mark of a move. Best is the engine's first choice only (as chess.com counts it); any other move losing
 * 2 points or less is excellent. `isBest` undefined: the first choice was not recorded, so the old rule applies
 * (the first choice, or less than half a point lost, is best).
 */
export function labelFor(loss: number, isBest: boolean | undefined, missed: boolean): MoveLabel | undefined {
  if (missed) return 'miss';
  // a loss that cannot be worked out (missing, or not a number) gets no mark
  if (typeof loss !== 'number' || !Number.isFinite(loss)) return undefined;
  if (isBest || (isBest === undefined && loss < 0.5)) return 'best';
  if (loss <= LABELS.excellent) return 'excellent';
  if (loss <= LABELS.good) return 'good';
  if (loss <= LABELS.inaccuracy) return 'inaccuracy';
  if (loss <= LABELS.mistake) return 'mistake';
  return 'blunder';
}

// ---------- game accuracy ----------
// The average quality of a side's moves, on a 0 to 100 scale that reads like the big chess sites; this app's own
// estimate. It is the weighted average of the side's move accuracies (moveAccuracy), put through one fixed curve
// (ACCURACY_SCALE). One bad move lowers it a little, not by half. A move played in an already lost position counts
// less (ACCURACY_LOST), because such moves lose almost nothing and used to lift a hopeless game towards 100.

/** The average of move accuracies (0..100) on the shown scale: 100 - k * (100 - raw) ^ p, kept in 0..100. */
export function scaledAccuracy(raw: number): number {
  const gap = Math.max(0, Math.min(100, 100 - raw));
  const shown = 100 - ACCURACY_SCALE.k * gap ** ACCURACY_SCALE.p;
  return Math.max(0, Math.min(100, shown));
}

/** A side's accuracy in a game (or in one phase of it). Undefined when it made no move there. */
export function sideAccuracy(moves: MoveRecord[], who: 'player' | 'opponent', phase?: Phase): number | undefined {
  const raw = playerAccuracy(moves, who, phase);
  return raw === undefined ? undefined : scaledAccuracy(raw);
}

/**
 * The weighted sum of one side's move accuracies, the total weight and the number of moves behind it, optionally
 * within one phase. A move played in an already lost position (winning chance before the move below
 * ACCURACY_LOST.below) counts ACCURACY_LOST.weight instead of 1. Moves whose score or loss is missing or not a real
 * number are skipped. Many games can be pooled move by move by adding these up (sum / weights is playerAccuracy).
 */
export function accuracySums(
  moves: MoveRecord[],
  who: 'player' | 'opponent',
  phase?: Phase,
): { sum: number; weights: number; moves: number } {
  let sum = 0;
  let weights = 0;
  let n = 0;
  for (const m of moves) {
    if (m.isPlayer !== (who === 'player')) continue;
    if (phase !== undefined && m.phase !== phase) continue;
    if (!Number.isFinite(m.accuracy) || !Number.isFinite(m.loss)) continue;
    const lost = Number.isFinite(m.winBefore) && m.winBefore < ACCURACY_LOST.below;
    const w = lost ? ACCURACY_LOST.weight : 1;
    sum += w * m.accuracy;
    weights += w;
    n++;
  }
  return { sum, weights, moves: n };
}

/**
 * Weighted average move accuracy of one side, optionally within one phase (see accuracySums for the weights and
 * the moves skipped). Undefined when no usable move is left.
 */
export function playerAccuracy(
  moves: MoveRecord[],
  who: 'player' | 'opponent',
  phase?: Phase,
): number | undefined {
  const { sum, weights } = accuracySums(moves, who, phase);
  if (weights === 0) return undefined;
  return sum / weights;
}
