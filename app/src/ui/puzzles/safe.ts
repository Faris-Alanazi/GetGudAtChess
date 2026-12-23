// "Safe or not?", as plain steps: one move is drawn on a position from his games. He says safe or not safe; when it is
// not safe and he said so, he plays their answer on the board. Then the answer is out. The page shows it (SessionScreen.tsx).
import { applyUci } from '../../rush/run';
import type { ItemResult, SafeRound } from '../../trainer/types';

/** How long a wrong answer for them stays on the board. */
const MARK_MS = 800;

export interface SafePlay {
  kind: 'safe';
  round: SafeRound;
  /** ask: safe or not? reply: he was right that it is not safe; now their answer. mark: a wrong one stands for a moment. over. */
  phase: 'ask' | 'reply' | 'mark' | 'over';
  /** The position on the board, and the move that led to it. */
  fen: string;
  last?: string;
  /** What he said (true: "safe"), and whether he then found their answer. */
  said?: boolean;
  sawWhy?: boolean;
  since: number;
  ms: number;
}

export const beginSafe = (round: SafeRound, now: number): SafePlay => ({ kind: 'safe', round, phase: 'ask', fen: round.fen, since: now, ms: 0 });

export function saySafe(s: SafePlay, safe: boolean, now: number): SafePlay {
  if (s.phase !== 'ask') return s;
  const said = { ...s, said: safe, ms: Math.max(0, now - s.since) };
  if (safe || s.round.safe) return { ...said, phase: 'over' };
  const after = applyUci(s.round.fen, s.round.uci);
  return after ? { ...said, phase: 'reply', fen: after.fen, last: s.round.uci } : { ...said, phase: 'over', sawWhy: false };
}

/** Their answer, played by him: any reply that punishes the move is right, also one that punishes it less than the best. */
export function playReply(s: SafePlay, uci: string): SafePlay {
  if (s.phase !== 'reply') return s;
  const after = applyUci(s.fen, uci);
  if (!after) return s;
  const sawWhy = after.mate || s.round.replies.includes(uci) || !!s.round.also?.includes(uci);
  return { ...s, phase: sawWhy ? 'over' : 'mark', fen: after.fen, last: uci, sawWhy };
}

/** "Show me": he does not see their answer. */
export const showReply = (s: SafePlay): SafePlay => (s.phase === 'reply' ? { ...s, phase: 'over', sawWhy: false } : s);

export const waitSafe = (s: SafePlay): number | null => (s.phase === 'mark' ? MARK_MS : null);
export const tickSafe = (s: SafePlay): SafePlay => (s.phase === 'mark' ? { ...s, phase: 'over' } : s);

/** How it went; null while he still has something to answer. */
export function safeResult(s: SafePlay): ItemResult | null {
  if (s.said === undefined || s.phase === 'ask' || s.phase === 'reply') return null;
  return { ok: s.said === s.round.safe, ms: s.ms, said: s.said, ...(s.sawWhy === undefined ? {} : { sawWhy: s.sawWhy }) };
}

export interface SafeAnswer {
  startFen: string;
  /** The move that was asked, then what follows. */
  line: string[];
  /** How many of its moves are on the board at first. */
  at: number;
  /** The rest is played out for him, move by move. */
  playOut: boolean;
}

export function safeAnswer(s: SafePlay): SafeAnswer {
  const { round: r } = s;
  if (s.sawWhy && s.last) {
    const rest = s.last === r.line[0] ? r.line : [s.last];
    return { startFen: r.fen, line: [r.uci, ...rest], at: 2, playOut: false };
  }
  return { startFen: r.fen, line: [r.uci, ...r.line], at: 1, playOut: s.said !== r.safe || s.sawWhy === false };
}
