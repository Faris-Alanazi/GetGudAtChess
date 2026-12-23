import type { ParsedMove, Phase } from '../contracts/types';
import { OPENING_CAP_MOVE, PIECE_VALUE } from '../contracts/config';

const MIDDLEGAME_PIECES = 10;
const ENDGAME_PIECES = 6;
/** An endgame also needs little material: each side's pieces worth this or less (Speelman's rule)... */
const ENDGAME_SIDE_POINTS = 13;
/** ...or one side down to this or less (a single bishop or knight, or nothing): queen and rook against a lone king. */
const ENDGAME_LONE_POINTS = 3;
const BACK_RANK_MIN = 4;
/** What a queen, rook, bishop and knight are worth (contracts/config.ts PIECE_VALUE), by FEN letter. */
const POINTS: Record<string, number> = { q: PIECE_VALUE.queen, r: PIECE_VALUE.rook, b: PIECE_VALUE.bishop, n: PIECE_VALUE.knight };

interface PositionFacts {
  majorsMinors: number;
  whiteBack: number;
  blackBack: number;
  capPassed: boolean;
  whitePoints: number; // White's queens, rooks, bishops and knights, in points
  blackPoints: number;
}

/** Facts about one position read straight from its FEN. */
function positionFacts(fen: string): PositionFacts {
  const [board, turn, , , , full] = fen.split(' ');
  const ranks = board.split('/');
  let majorsMinors = 0;
  for (const ch of board) if ('qrbnQRBN'.includes(ch)) majorsMinors++;
  const count = (rank: string, upper: boolean) =>
    [...rank].filter((c) => /[a-z]/i.test(c) && (upper ? c === c.toUpperCase() : c === c.toLowerCase())).length;
  const whiteBack = count(ranks[7] ?? '', true);
  const blackBack = count(ranks[0] ?? '', false);
  const fm = Number(full) || 1;
  const capPassed = fm > OPENING_CAP_MOVE || (fm === OPENING_CAP_MOVE && turn === 'b');
  let whitePoints = 0;
  let blackPoints = 0;
  for (const ch of board) {
    const v = POINTS[ch.toLowerCase()];
    if (!v) continue;
    if (ch === ch.toUpperCase()) whitePoints += v;
    else blackPoints += v;
  }
  return { majorsMinors, whiteBack, blackBack, capPassed, whitePoints, blackPoints };
}

/**
 * An endgame: 6 or fewer queens, rooks, bishops and knights in all, AND little material: each side's pieces worth
 * 13 or less, or one side down to 3 or less. "6 pieces" alone counted a queen like a knight, so queen and two rooks
 * against queen and rook was an "endgame" (half of the endgames began like that).
 */
function isEndgame(f: PositionFacts): boolean {
  if (f.majorsMinors > ENDGAME_PIECES) return false;
  const bothLight = f.whitePoints <= ENDGAME_SIDE_POINTS && f.blackPoints <= ENDGAME_SIDE_POINTS;
  return bothLight || Math.min(f.whitePoints, f.blackPoints) <= ENDGAME_LONE_POINTS;
}

/** Phase of a single position, given the phase reached so far (phases never go back). */
export function phaseOf(fen: string, sofar: Phase = 'opening'): Phase {
  const f = positionFacts(fen);
  if (sofar === 'endgame' || isEndgame(f)) return 'endgame';
  if (
    sofar === 'middlegame' ||
    f.majorsMinors <= MIDDLEGAME_PIECES ||
    f.whiteBack < BACK_RANK_MIN ||
    f.blackBack < BACK_RANK_MIN ||
    f.capPassed
  ) return 'middlegame';
  return 'opening';
}

/** Phase of each move = phase of the position before it, from the positions alone (the recount uses this). */
export function phasesForFens(fensBefore: string[]): Phase[] {
  let cur: Phase = 'opening';
  return fensBefore.map((fen) => (cur = phaseOf(fen, cur)));
}

/** Phase of each move = phase of the position before it. */
export function phasesForGame(moves: ParsedMove[]): Phase[] {
  return phasesForFens(moves.map((m) => m.fenBefore));
}
