// "Find the move", as plain steps: their move first where the puzzle has one, then his turn, their answer in a longer
// puzzle, until it is solved, missed, or he asks for the answer. Every kind of practice uses it, and rush/run.ts judges
// every move (playMove), so a move that is right in a rush is right everywhere. The page shows it (SessionScreen.tsx).
import { applyUci, gameSteps, playMove, startRun } from '../../rush/run';
import type { RushPuzzle } from '../../rush/types';
import type { ItemResult } from '../../trainer/types';

/** Their move is played this long after the puzzle appears; their answer inside a longer puzzle; how long a wrong move stays. */
const LEAD_MS = 400;
const REPLY_MS = 450;
const MARK_MS = 800;

export interface FindPlay {
  kind: 'puzzle';
  puzzle: RushPuzzle;
  /**
   * lead: their move is about to be played. solve: his turn. reply: he was right, their answer is about to come.
   * mark: his wrong move stands on the board for a moment. over: the answer is out.
   */
  phase: 'lead' | 'solve' | 'reply' | 'mark' | 'over';
  /** The position on the board, and the move that led to it. */
  fen: string;
  last?: string;
  /** His right moves and their answers so far. */
  moves: string[];
  /** He asked for a hint: it then counts as not solved. */
  hint: boolean;
  end?: 'solved' | 'missed' | 'shown';
  /** The wrong move he tried. */
  tried?: string;
  /** When his time began (ms), and how much he used once it is judged. */
  since: number;
  ms: number;
}

export function beginFind(puzzle: RushPuzzle, now: number): FindPlay {
  const base = { kind: 'puzzle' as const, puzzle, moves: [], hint: false, since: now, ms: 0 };
  return puzzle.lead ? { ...base, phase: 'lead', fen: puzzle.lead.fen } : { ...base, phase: 'solve', fen: puzzle.fen };
}

/** How long the board waits before it goes on by itself; null: it waits for him. */
export const waitFind = (s: FindPlay): number | null =>
  (s.phase === 'lead' ? LEAD_MS : s.phase === 'reply' ? REPLY_MS : s.phase === 'mark' ? MARK_MS : null);

/** The wait is over. */
export function tickFind(s: FindPlay, now: number): FindPlay {
  if (s.phase === 'lead') return { ...s, phase: 'solve', fen: s.puzzle.fen, last: s.puzzle.lead!.uci, since: now };
  if (s.phase === 'reply') {
    const reply = s.puzzle.solution[s.moves.length];
    return { ...s, phase: 'solve', fen: applyUci(s.fen, reply)!.fen, last: reply, moves: [...s.moves, reply] };
  }
  return s.phase === 'mark' ? { ...s, phase: 'over' } : s;
}

export function findMove(s: FindPlay, uci: string, now: number): FindPlay {
  if (s.phase !== 'solve') return s;
  const after = applyUci(s.fen, uci);
  if (!after) return s;
  const { result } = playMove({ ...startRun('noclock', [], 0), current: { puzzle: s.puzzle, step: s.moves.length, fen: s.fen, since: 0 } }, uci, 0);
  const played = { ...s, fen: after.fen, last: uci };
  if (result === 'continue') return { ...played, phase: 'reply', moves: [...s.moves, uci] };
  const ms = Math.max(0, now - s.since);
  if (result === 'solved') return { ...played, phase: 'over', end: 'solved', moves: [...s.moves, uci], ms };
  return { ...played, phase: 'mark', end: 'missed', tried: uci, ms };
}

export function showAnswer(s: FindPlay, now: number): FindPlay {
  return s.phase === 'solve' ? { ...s, phase: 'over', end: 'shown', ms: Math.max(0, now - s.since) } : s;
}

/** The right move where he now stands. */
const rightMove = (s: FindPlay, step = s.moves.length): string => s.puzzle.solution[step] ?? s.puzzle.accepted?.[0] ?? '';

/** The square of the piece that moves, once he asked for a hint and it is his turn. */
export const hintSquare = (s: FindPlay): string | null => (s.hint && s.phase === 'solve' ? rightMove(s).slice(0, 2) : null);

/** How it went, as soon as it is judged (the wrong move may still stand on the board); null before that. */
export function findResult(s: FindPlay): ItemResult | null {
  if (!s.end) return null;
  return {
    ok: s.end === 'solved' && !s.hint, ms: s.ms,
    ...(s.hint ? { hint: true } : {}),
    ...(s.tried ? { played: s.tried } : {}),
  };
}

export interface FindAnswer {
  /** The line on the study board: their first move, then the solution. */
  startFen: string;
  line: string[];
  /** How many of its moves come before the position he had to solve (the last one, in a longer puzzle). */
  base: number;
  /** How many are on the board at first: after his right move, or the position he missed. */
  at: number;
  /** The right move there. */
  right: string;
  /** One of his own positions, solved with a good move that is not the engine's first choice: that one. */
  better?: string;
}

/** One of his own positions holds one move only: the engine's saved line shows what it leads to, up to his third move. */
function ownLine(first: string, pv: string[] | undefined): string[] {
  if (pv?.[0] !== first) return [first];
  const n = Math.min(pv.length, 5);
  return pv.slice(0, n % 2 === 1 ? n : n - 1);
}

/** Once it is over. `pv`: the engine's saved line from one of his own positions. */
export function answerOf(s: FindPlay, pv?: string[]): FindAnswer {
  const { puzzle: p, moves } = s;
  const lead = p.lead ? [p.lead.uci] : [];
  const solved = s.end === 'solved';
  const step = solved ? moves.length - 1 : moves.length;
  const right = solved ? moves[step] : rightMove(s, step);
  let rest: string[];
  if (p.source === 'own') rest = ownLine(right, pv);
  else rest = solved && moves.some((m, i) => m !== p.solution[i]) ? moves : p.solution;
  const base = lead.length + step;
  const best = rightMove(s, step);
  return {
    startFen: p.lead?.fen ?? p.fen, line: [...lead, ...rest], base, at: solved ? base + 1 : base, right,
    ...(p.source === 'own' && solved && best !== right ? { better: best } : {}),
  };
}

/** One of his own positions as it went in the game: his move, and their best answer when it is known (`punish`). */
export function gameOf(p: RushPuzzle, punish: string[] | undefined): { startFen: string; line: string[] } | null {
  const steps = p.source === 'own' ? gameSteps(p.fen, p.playedSan, punish) : null;
  return steps && { startFen: p.fen, line: steps.slice(1).map((x) => x.uci!) };
}
