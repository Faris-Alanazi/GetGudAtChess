// One round of board vision as plain steps: a move plays, its looks are asked one at a time, he taps every piece that
// answers (or none), checks, and goes on to the next look or the next move. Used by the session screen (ui/puzzles).
import { sanToWords } from '../../../coach/protocol';
import type { VisionAttempt, VisionLook } from '../../../contracts/types';
import type { Stretch, StretchMove } from '../../../core';
import { checkAnswer, hasPiece, type Checked } from './marks';

/** How long the board stands before the move is played on it. */
export const MOVE_MS = 450;

export interface RoundResult extends Checked { ply: number; ms: number }

export interface LookRound {
  stretch: Stretch;
  /** The looks of his level; on a move the engine does not agree with, look 2 is left out (looksOn). */
  looks: VisionLook[];
  /** The move, and the look on it. */
  i: number;
  j: number;
  /** move: the board before the move. ask: his turn to tap. checked: the answer is marked. */
  phase: 'move' | 'ask' | 'checked';
  picked: string[];
  checked: Checked | null;
  /** A word about his last tap ("There is no piece on that square."). */
  note: string;
  results: RoundResult[];
  /** When this look was asked (ms). */
  since: number;
}

export const beginRound = (stretch: Stretch, looks: VisionLook[]): LookRound => ({
  stretch, looks, i: 0, j: 0, phase: 'move', picked: [], checked: null, note: '', results: [], since: 0,
});

export const moveOf = (r: LookRound): StretchMove => r.stretch.moves[r.i];

/** The looks asked on the move on the board. */
export function looksOn(r: LookRound): VisionLook[] {
  const m = moveOf(r);
  return m.looks?.length ? r.looks.filter((l) => m.looks.includes(l)) : r.looks;
}

export const lookOf = (r: LookRound): VisionLook => looksOn(r)[Math.min(r.j, looksOn(r).length - 1)];

/** The last look of the last move. */
export const isLastLook = (r: LookRound): boolean => r.j + 1 >= looksOn(r).length && r.i + 1 >= r.stretch.moves.length;

/** The move is played: the first look is asked. */
export const playRoundMove = (r: LookRound, now: number): LookRound => (r.phase === 'move' ? { ...r, phase: 'ask', since: now } : r);

export function tapSquare(r: LookRound, square: string): LookRound {
  if (r.phase !== 'ask') return r;
  if (!hasPiece(moveOf(r).picture.fenAfter, square)) return { ...r, note: 'There is no piece on that square.' };
  return { ...r, note: '', picked: r.picked.includes(square) ? r.picked.filter((s) => s !== square) : [...r.picked, square] };
}

export const clearTaps = (r: LookRound): LookRound => (r.phase === 'ask' ? { ...r, picked: [], note: '' } : r);

export function checkRound(r: LookRound, now: number): LookRound {
  if (r.phase !== 'ask') return r;
  const checked = checkAnswer(moveOf(r).picture, lookOf(r), r.picked);
  return { ...r, phase: 'checked', checked, note: '', results: [...r.results, { ...checked, ply: moveOf(r).ply, ms: Math.max(0, Math.round(now - r.since)) }] };
}

/** The next look, or the next move (its board first); null after the last one. */
export function nextLook(r: LookRound, now: number): LookRound | null {
  if (r.phase !== 'checked') return r;
  const fresh = { ...r, picked: [], checked: null, note: '' };
  if (r.j + 1 < looksOn(r).length) return { ...fresh, j: r.j + 1, phase: 'ask', since: now };
  // the phase changes together with the move: no frame may show the next move already played
  return r.i + 1 < r.stretch.moves.length ? { ...fresh, i: r.i + 1, j: 0, phase: 'move' } : null;
}

/** Nothing missed and nothing tapped by mistake. */
export const roundClean = (results: readonly Checked[]): boolean => results.length > 0 && results.every((c) => !c.missed.length && !c.wrong.length);

/** The answer just checked, as it is saved. */
export function attemptOf(r: LookRound, level: number, source: VisionAttempt['source'], at: number): VisionAttempt {
  const c = r.results[r.results.length - 1];
  const { gameId } = r.stretch;
  return {
    id: `${gameId}:${c.ply}:${c.look}:${at}`, at, look: c.look, gameId, ply: c.ply, fen: moveOf(r).picture.fenAfter,
    answer: c.answer.length, found: c.found.length, missed: c.missed.length, wrong: c.wrong.length, ms: c.ms, level, source,
  };
}

// ----- its words -----

/** "Their move 10... bishop to c5". */
export function moveTitle(m: StretchMove): string {
  return `${m.isPlayer ? 'Your' : 'Their'} move ${Math.ceil(m.ply / 2)}${m.ply % 2 === 0 ? '...' : '.'} ${sanToWords(m.picture.san)}`;
}

/** How one look went, in one line. */
export function checkedWords(c: Checked): { clean: boolean; text: string } {
  const clean = !c.missed.length && !c.wrong.length;
  if (!c.answer.length) return { clean, text: clean ? 'Right: nothing.' : 'There was nothing to find.' };
  return { clean, text: `${c.found.length} of ${c.answer.length} found${c.wrong.length ? `, ${c.wrong.length} tapped by mistake` : ''}.` };
}
