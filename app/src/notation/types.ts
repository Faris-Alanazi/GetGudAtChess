// The notation trainer's records: one answer per prompt, kept in a session (collection 'notation_sessions').
import type { Color } from '../contracts/types';

export type NotationMode = 'square' | 'move';
export type PieceName = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export interface NotationAnswer {
  mode: NotationMode;
  /** The square asked for ("e4"), or the move in the move list's notation ("Qd8"). */
  target: string;
  /** The side at the bottom of the board. */
  side: Color;
  /** From the prompt to the answer. */
  ms: number;
  ok: boolean;
  /** When it was answered (ms since epoch). */
  at: number;
  /** Play the move: the piece that moves. */
  piece?: PieceName;
  /** A miss: what he answered instead. Find the square: the square he clicked; Play the move: the move he played, in
   *  the move list's notation. Answers saved before 20 Dec 2026 do not have it. */
  picked?: string;
  /** No answer within MAX_MS (timing.ts): a time-out, its own outcome: not a miss and not a slow right answer. */
  timeout?: boolean;
}

export interface NotationSession {
  id: string;
  /** When the session started. */
  at: number;
  answers: NotationAnswer[];
}
