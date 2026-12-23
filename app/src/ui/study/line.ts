// The moves on the study board, as plain logic: the page's own line (the answer of a puzzle, a game, a line of the
// course), his own tries that leave it, and what the score bar shows. Tested without a browser (line.test.ts).
import { Chess } from 'chess.js';
import type { EngineLine } from '../../contracts/types';

/** One move on the study board. */
export interface StudyStep { san: string; uci: string; fen: string }

/** Plays one move (uci "e2e4", or as written "Nf3"); null when it is not legal there. */
export function stepFrom(fen: string, move: string): StudyStep | null {
  try {
    const c = new Chess(fen);
    const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(move);
    const m = c.move(uci ? { from: uci[1], to: uci[2], promotion: uci[3] } : move);
    return { san: m.san, uci: m.from + m.to + (m.promotion ?? ''), fen: c.fen() };
  } catch {
    return null;
  }
}

/** The page's line as steps; it stops at the first move that is not legal. */
export function stepsOf(startFen: string, line: readonly string[]): StudyStep[] {
  const out: StudyStep[] = [];
  let fen = startFen;
  for (const move of line) {
    const s = stepFrom(fen, move);
    if (!s) break;
    out.push(s);
    fen = s.fen;
  }
  return out;
}

/** How many moves two lists have in common from the start. */
export function sameUntil(a: readonly StudyStep[], b: readonly StudyStep[]): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i].uci === b[i].uci) i++;
  return i;
}

/** A move played at step `at`: it goes on along the moves already there, or starts a new end from here. Null: not legal. */
export function played(startFen: string, steps: StudyStep[], at: number, uci: string): { steps: StudyStep[]; at: number } | null {
  const s = stepFrom(at === 0 ? startFen : steps[at - 1].fen, uci);
  if (!s) return null;
  if (steps[at]?.uci === s.uci) return { steps, at: at + 1 };
  return { steps: [...steps.slice(0, at), s], at: at + 1 };
}

/** Without the counters: the same pieces, side to move and castling. */
const board = (fen: string): string => fen.split(' ').slice(0, 3).join(' ');

/** A line from one of the positions of these moves: they stay up to there, its own follow, and its first one is on the board.
 *  Null: that position is not among them, or nothing of it can be played. */
export function lineFrom(startFen: string, steps: readonly StudyStep[], from: string, moves: readonly string[]): { steps: StudyStep[]; at: number } | null {
  const k = board(startFen) === board(from) ? 0 : steps.findIndex((s) => board(s.fen) === board(from)) + 1;
  if (k === 0 && board(startFen) !== board(from)) return null;
  const line = stepsOf(k === 0 ? startFen : steps[k - 1].fen, moves);
  return line.length ? { steps: [...steps.slice(0, k), ...line], at: k + 1 } : null;
}

/** What the score bar shows: White's winning chance and a mate, from the engine's top line (or the finished game). */
export function barOf(fen: string, update: { lines: EngineLine[]; done: boolean } | null): { whiteWin?: number; mate?: number } {
  if (!update || (!update.lines.length && !update.done)) return {};
  const white = fen.split(' ')[1] !== 'b';
  const top = update.lines[0];
  if (top) return { whiteWin: white ? top.win : 100 - top.win, mate: top.mate || undefined };
  try {
    if (new Chess(fen).isCheckmate()) return { whiteWin: white ? 0 : 100 };
  } catch { /* an odd position: level */ }
  return { whiteWin: 50 };
}
