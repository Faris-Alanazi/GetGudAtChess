// The two special move marks: "Brilliant" and "Great".
//
// The two words mean what chess sites mean by them. Two of the limits (2 points lost at most, 10 points better than the
// next move) are also those of Chesskit, another game review (https://github.com/GuillaumeSD/Chesskit), where the marks
// are called "Splendid" and "Perfect". None of its code is used here.
//
// The rules follow a study of real games, which matched chess.com's published wording:
//   Both marks: the move keeps the win (at most 2 points lost, on the capped scale AND on the mate-aware scale of
//     lineValue, or the game stays completely won, see keepsTheWin), it does not leave the mover worse (50 or more
//     on the mate-aware scale), and the mover's best other choice is known.
//   Great: the engine's first choice, and either the only good move (10 or more better than the best other move,
//     which leaves the mover worse than equal) or the move that turned the game. Never when the mover was in check,
//     never with fewer than 6 legal moves, never a plain recapture or a capture that simply wins material.
//   Brilliant: a real piece sacrifice that works. Since the study it may come inside a winning attack too: the
//     old gate "the best other move was not winning anyway" is gone.
//
// A simple count of the material until two quiet moves was tried on 356 real games and marked ordinary trades (it takes
// knight for bishop for a loss, and short engine lines fool it). So the sacrifice test here is stricter, and every part
// of it can be checked on the board:
//   1. Accepted at once: the opponent's best reply takes material, and after the mover's own answer the mover
//      is at least 2 points of material down (pawn 1, knight 3, bishop 3, rook 5, queen 9), with a piece
//      among what the mover gave, not only pawns.
//   2. By choice: the mover's best other move keeps at least 2 points more. A piece that was lost anyway is
//      not a sacrifice.
//   3. It is not a trade in disguise: four moves later the mover is still that material down, or has won more
//      than the mover gave, or it is checkmate. A line that just ends level is an ordinary exchange.
//   4. Every mark, Great included, is only given after the engine's long look at both positions
//      (see withSpecials and analyseGame). Its quick look only picks the moves worth checking.
//   5. Great is not given for the obvious move: besides a plain recapture, a capture that simply wins
//      material on its square (2 points or more by plain counting) never counts.
//   6. A Brilliant must also hold at a deep search: 10 million nodes or more, on the engine the game was analysed with
//      (see BRILLIANT_CHECK). Only the moves the rule picks get that search (core/brilliant.ts), and it is
//      saved on the move, so a recount never needs the engine (checkedVerdict). A pick that does not hold gets the mark
//      it would otherwise have: Great, or its plain mark.
//   7. It has a point. Where the game is a draw with the move and just as much a draw without it, a piece given for
//      nothing is not Brilliant: a dead draw stays one whatever is thrown away (onlyADraw).
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { BrilliantCheck, EngineLine, GameAnalysis, MoveRecord, SpecialWhy } from '../contracts/types';
import { seeGain } from './board';
import { lineValue } from './win';

export type SpecialMark = 'brilliant' | 'great';

/** Raise this when the rules change: saved analyses with another number get their marks worked out again. */
/** 4: the grading study's Brilliant / Great (mate-aware values, no "winning anyway" gate, new Great exclusions). */
/** 5: Great marks the idea, not its repetition (greatBlocked). */
/** 6: no Brilliant for a sacrifice that only makes a forced mate longer (delaysMate). */
/** 7: no Brilliant for a piece given away in a dead draw (onlyADraw). */
export const SPECIAL_VERSION = 7;

/** The numbers of the rules: winning-chance points, then material (pawns), half-moves and move counts. */
export const SPECIAL = {
  keeps: 2,          // a special move may lose at most this (chess.com: "best or nearly best")
  notWorse: 50,      // the mover must not be worse after a special move
  onlyMoveGap: 10,   // Great: better than the best other move by at least this, or the swing of "turned the game"
  altNotGood: 50,    // Great, only good move: the best other move leaves the mover worse than equal
  minLegal: 6,       // Great: a position with fewer legal moves is near-forced
  sacrifice: 2,      // Brilliant: material really given, in pawns
  horizon: 8,        // Brilliant: half-moves looked at after the mover's move
  drawn: 1,          // Brilliant: this close to 50 with the move and without it, and the game is a draw either way
  freeCapture: 2,    // Great: a capture that simply wins this much on its square is the obvious move
  wonCapped: 97.4,   // "completely won" on the capped scale: a mate and +10 pawns both read 97.5 there
  shortMate: 3,      // a mate in this many or fewer must be played, never skipped for a special mark
  missWinning: 75,   // Miss (a handed chance): the mover was winning before
  missNotLost: 25,   // Miss (a handed chance): and is not lost after
};

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const params = (uci: string) => ({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci.slice(4, 5) || undefined });
const r1 = (n: number) => Math.round(n * 10) / 10;

/** White's material minus Black's, in pawns. */
function materialDifference(game: Chess): number {
  let diff = 0;
  for (const row of game.board()) {
    for (const sq of row) if (sq) diff += sq.color === 'w' ? VALUE[sq.type] : -VALUE[sq.type];
  }
  return diff;
}

/** The piece this move takes, if it takes one (also a pawn taken in passing). */
function takenBy(fen: string, uci: string): PieceSymbol | undefined {
  try {
    return new Chess(fen).move(params(uci)).captured;
  } catch {
    return undefined;
  }
}

export interface Swing {
  /** The mover's material after each half-move of the line, compared with before it. Index 0 is the mover's own move, 1 the reply, 2 the mover's answer. */
  after: number[];
  /** Where it stands at the end of the part looked at (the mover's move and up to 8 half-moves more). */
  end: number;
  /** The mover gives checkmate inside that part. */
  mates: boolean;
  /** What the reply took from the mover and what the mover took with the mover's move and the mover's answer, after equal values cancel out. */
  gave: PieceSymbol[];
  took: PieceSymbol[];
}

/** What the mover's material does along a line that starts with the mover's own move. Null when that move cannot be played. */
export function swingOf(fenBefore: string, line: string[]): Swing | null {
  let game: Chess;
  try {
    game = new Chess(fenBefore);
  } catch {
    return null;
  }
  const mover = game.turn();
  const sign = mover === 'w' ? 1 : -1;
  const start = materialDifference(game);
  const after: number[] = [];
  const taken: (PieceSymbol | undefined)[] = [];
  let mates = false;
  for (const mv of line.slice(0, 1 + SPECIAL.horizon)) {
    let full;
    try {
      full = game.move(params(mv));
    } catch {
      break; // the line cannot be played further: it ends here
    }
    after.push((materialDifference(game) - start) * sign);
    taken.push(full.captured);
    if (game.isCheckmate()) {
      mates = full.color === mover;
      break;
    }
    if (game.isGameOver()) break;
  }
  if (!after.length) return null;
  const gave: PieceSymbol[] = taken[1] ? [taken[1]] : [];
  const took: PieceSymbol[] = [taken[0], taken[2]].filter((p): p is PieceSymbol => !!p);
  for (const p of took.slice()) {
    const same = gave.findIndex((g) => VALUE[g] === VALUE[p]);
    if (same >= 0) {
      gave.splice(same, 1);
      took.splice(took.indexOf(p), 1);
    }
  }
  return { after, end: after[after.length - 1], mates, gave, took };
}

/** Points 1 and 3 of the sacrifice test: accepted at once, and not a trade in disguise. `pvAfter` starts with the opponent's reply. */
export function sacrificeOf(fenBefore: string, uci: string, pvAfter: string[]): Swing | null {
  if (!pvAfter.length) return null;
  const s = swingOf(fenBefore, [uci, ...pvAfter]);
  if (!s || s.after.length < 3) return null; // no answer of the mover's in the line: nothing is proven
  if (s.after[2] > -SPECIAL.sacrifice) return null;
  if (!s.gave.some((p) => p !== 'p')) return null;
  if (!(s.mates || s.end <= -SPECIAL.sacrifice || s.end >= 1)) return null;
  return s;
}

export function isPieceSacrifice(fenBefore: string, uci: string, pvAfter: string[]): boolean {
  return sacrificeOf(fenBefore, uci, pvAfter) !== null;
}

/** The quick test: after the reply, or after the mover's answer to it, the mover is 2 points or more down. Picks the moves worth the long look. */
export function looksLikeSacrifice(fenBefore: string, uci: string, pvAfter: string[]): boolean {
  if (!pvAfter.length) return false;
  const s = swingOf(fenBefore, [uci, ...pvAfter]);
  return !!s && s.after.slice(1, 3).some((x) => x <= -SPECIAL.sacrifice);
}

/** The opponent's last move took something, and this move takes back on the same square. */
function takesBack(fenTwoAgo: string, prevUci: string, uci: string): boolean {
  try {
    const last = new Chess(fenTwoAgo).move(params(prevUci));
    return last.isCapture() && last.to === uci.slice(2, 4);
  } catch {
    return false;
  }
}

export interface SpecialInput {
  fenBefore: string;
  uci: string;
  /** The mover's winning chance before the move with best play, and after the move the mover played. */
  winBefore: number;
  winAfter: number;
  /** The mover's best other choice: the engine's best line that does NOT start with the move the mover played. Its winning chance, and its moves (uci). */
  altWin?: number;
  altPv?: string[];
  /** The engine's best line from the position after the move (uci), starting with the opponent's reply. */
  pvAfter?: string[];
  /** The position before the opponent's last move, and that move: to spot a plain recapture. */
  fenTwoAgo?: string;
  prevUci?: string;
  // Mate facts, all from the MOVER's point of view (+ the mover mates in n, - the mover is mated in n). Absent: no
  // forced mate known, and the capped winning chances above are all there is.
  /** A forced mate with the engine's best move (the spec's `mateBefore`). */
  mateBefore?: number;
  /** A forced mate after the move played (the spec's `mateAfter`); 0 = the move itself gave checkmate. */
  mateAfter?: number;
  /** A forced mate with the mover's best other choice (the spec's `altMate`). */
  altMate?: number;
  /** The move played was the engine's first choice. Unknown (undefined): Great does not ask. */
  isBest?: boolean;
}

/** The mover's mate-aware values before the move, after it, and of the best other choice (lineValue's scale). */
function values(i: SpecialInput): { before: number; after: number; alt?: number } {
  const before = i.mateBefore !== undefined ? lineValue({ mate: i.mateBefore }) : i.winBefore;
  const after = i.mateAfter === 0 ? 100 : i.mateAfter !== undefined ? lineValue({ mate: i.mateAfter }) : i.winAfter;
  const alt = i.altMate !== undefined ? lineValue({ mate: i.altMate }) : i.altWin;
  return { before, after, alt };
}

/**
 * The move keeps the win (both marks need it):
 *  - it loses at most `keeps` on the capped scale, and
 *  - it loses at most `keeps` on the mate-aware scale, OR the game is still completely won on the capped scale
 *    before and after (decisions §1a: a mate the search after the move did not find again is usually only its
 *    horizon) - but never when it skipped a short mate (mate in `shortMate` or fewer) and has no mate after.
 */
export function keepsTheWin(i: SpecialInput): boolean {
  if (i.winBefore - i.winAfter > SPECIAL.keeps) return false;
  const v = values(i);
  if (v.before - v.after <= SPECIAL.keeps) return true;
  const stillWon = i.winBefore >= SPECIAL.wonCapped && i.winAfter >= SPECIAL.wonCapped;
  const mateKept = i.mateAfter !== undefined && i.mateAfter >= 0;
  const skippedShortMate = i.mateBefore !== undefined && i.mateBefore >= 1 && i.mateBefore <= SPECIAL.shortMate && !mateKept;
  return stillWon && !skippedShortMate;
}

function onlyOneLegalMove(fen: string): boolean {
  try {
    return new Chess(fen).moves().length <= 1;
  } catch {
    return true;
  }
}

/** What both marks need: a known other choice, more than one legal move, a move that keeps the win, not "worse". */
function mayBeSpecial(i: SpecialInput): boolean {
  if (i.altWin === undefined && i.altMate === undefined) return false;
  if (!keepsTheWin(i)) return false;
  if (values(i).after < SPECIAL.notWorse) return false;
  if (onlyOneLegalMove(i.fenBefore)) return false;
  // a move that gives checkmate is Best, never Great or Brilliant (decisions §4b)
  return !(i.mateAfter === 0 || givesMate(i.fenBefore, i.uci));
}

function givesMate(fen: string, uci: string): boolean {
  try {
    const c = new Chess(fen);
    c.move(params(uci));
    return c.isCheckmate();
  } catch {
    return false;
  }
}

/** The mover was in check, or had fewer than `minLegal` moves: the move was (nearly) forced. */
function nearlyForced(fen: string): boolean {
  try {
    const c = new Chess(fen);
    return c.isCheck() || c.moves().length < SPECIAL.minLegal;
  } catch {
    return true;
  }
}

/**
 * The obvious move: (nearly) forced, a plain recapture, or taking something that is simply there to be won.
 * Playing it is no feat, so it is never Great and never praised. `prev`: the opponent's move before it.
 */
export function isObvious(fenBefore: string, uci: string, prev?: { fenBefore: string; uci: string }): boolean {
  return nearlyForced(fenBefore)
    || (!!prev && takesBack(prev.fenBefore, prev.uci, uci))
    || seeGain(fenBefore, uci) >= SPECIAL.freeCapture;
}

/** Great by the numbers: "the only good move" or "turned the game". Null when it is neither. */
function greatByNumbers(i: SpecialInput): { turned: boolean } | null {
  if (i.isBest === false) return null;              // only the engine's first choice
  if (isObvious(i.fenBefore, i.uci, i.fenTwoAgo && i.prevUci ? { fenBefore: i.fenTwoAgo, uci: i.prevUci } : undefined)) return null;
  const v = values(i);
  const onlyGoodMove = v.alt !== undefined && v.after - v.alt >= SPECIAL.onlyMoveGap && v.alt < SPECIAL.altNotGood;
  const turned = i.winAfter - i.winBefore > SPECIAL.onlyMoveGap && i.winBefore < 50 && i.winAfter > 50;
  if (onlyGoodMove) return { turned: false };
  if (turned) return { turned: true };
  return null;
}

/**
 * Brilliant only: the mover had a forced mate, the search after the move found one too, and it is not shorter. Such a
 * "sacrifice" only delays a mate the mover already had (one in three of the moves an earlier rule picked).
 * The engine's first choice is exempt, as two separate searches may count the same mate differently. A mate that the
 * search after the move did not find again stays (keepsTheWin): usually only its horizon.
 */
function delaysMate(i: SpecialInput): boolean {
  if (i.isBest || i.mateBefore === undefined || i.mateBefore < 1) return false;
  return i.mateAfter !== undefined && i.mateAfter >= i.mateBefore;
}

/**
 * Brilliant only: a draw with the sacrifice and a draw without it, and nothing comes back for the piece. Such a move only
 * looks brave (a bishop given away in a drawn ending of bishop against pawn, for example).
 */
function onlyADraw(i: SpecialInput, sac: Swing): boolean {
  if (sac.mates || sac.end >= 1) return false;
  const v = values(i);
  return v.alt !== undefined && Math.abs(v.after - 50) <= SPECIAL.drawn && Math.abs(v.alt - 50) <= SPECIAL.drawn;
}

/** The quick test: is this move worth the engine's long look? */
export function looksSpecial(i: SpecialInput): boolean {
  if (!mayBeSpecial(i)) return false;
  if (i.pvAfter && looksLikeSacrifice(i.fenBefore, i.uci, i.pvAfter)) return true;
  return greatByNumbers(i) !== null;
}

/**
 * The mark for one move and the reason for it, from the numbers given (they should come from the engine's long look).
 * `brilliant: false` gives the mark the move has without the Brilliant rule (Great, or none): what a Brilliant that the
 * deep check did not confirm gets instead (checkedVerdict).
 */
export function judgeSpecial(i: SpecialInput, o: { brilliant?: boolean } = {}): { mark: SpecialMark; why: SpecialWhy } | null {
  if (!mayBeSpecial(i)) return null;
  const sac = o.brilliant !== false && i.pvAfter && !delaysMate(i) ? sacrificeOf(i.fenBefore, i.uci, i.pvAfter) : null;
  if (sac && !onlyADraw(i, sac)) {
    // point 2, by choice: the mover's best other move must keep at least 2 points more (at every answer of the mover's in its line)
    const other = i.altPv?.length ? swingOf(i.fenBefore, i.altPv) : null;
    if (other) {
      const answers = other.after.filter((_, k) => k >= 2 && k % 2 === 0);
      const otherLow = answers.length ? Math.min(...answers) : other.end;
      if (otherLow - sac.after[2] >= SPECIAL.sacrifice) {
        const outcome = sac.mates ? 'mate' : sac.end >= 1 ? 'wins_more' : 'still_down';
        return { mark: 'brilliant', why: { gave: sac.gave.join(''), took: sac.took.join(''), outcome } };
      }
    }
  }
  const great = greatByNumbers(i);
  if (!great) return null;
  const v = values(i);
  const why: SpecialWhy = { altUci: i.altPv?.[0], altGap: r1(v.after - v.alt!), altValue: r1(v.alt!) };
  if (great.turned) why.turned = true;
  if (why.altUci === undefined) delete why.altUci;
  return { mark: 'great', why };
}

export function specialOf(i: SpecialInput): SpecialMark | null {
  return judgeSpecial(i)?.mark ?? null;
}

/** The rules' numbers for one move, from the engine's lines before it (P) and after it (Q). */
export function specialInput(
  m: { fenBefore: string; uci: string; fenAfter?: string },
  nums: { winBefore: number; winAfter: number },
  P: EngineLine[],
  Q: EngineLine[],
  prev?: { fenBefore: string; uci: string },
): SpecialInput {
  const alt = P.find((l) => l.uci !== m.uci);
  return {
    fenBefore: m.fenBefore,
    uci: m.uci,
    winBefore: nums.winBefore,
    winAfter: nums.winAfter,
    altWin: alt?.win,
    altPv: alt?.pv,
    pvAfter: Q[0]?.pv,
    fenTwoAgo: prev?.fenBefore,
    prevUci: prev?.uci,
    ...mateFacts(P, Q, m.fenAfter),
    ...(alt?.mate !== undefined ? { altMate: alt.mate } : {}),
    ...(P[0] ? { isBest: P[0].uci === m.uci } : {}),
  };
}

/** The mate facts around one move from the lines before it (P) and after it (Q), from the mover's point of view. */
function mateFacts(P: EngineLine[], Q: EngineLine[], fenAfter?: string): Pick<SpecialInput, 'mateBefore' | 'mateAfter'> {
  const out: Pick<SpecialInput, 'mateBefore' | 'mateAfter'> = {};
  if (P[0]?.mate !== undefined) out.mateBefore = P[0].mate;
  if (Q.length === 0) {
    if (fenAfter && gaveMate(fenAfter)) out.mateAfter = 0;
  } else if (Q[0].mate !== undefined) {
    const v = -Q[0].mate;
    out.mateAfter = v === 0 ? 0 : v;   // a plain 0, never -0
  }
  return out;
}

function gaveMate(fen: string): boolean {
  try {
    return new Chess(fen).isCheckmate();
  } catch {
    return false;
  }
}

// ---------- Great marks the idea, not its repetition ----------

/** The position without the move counters: pieces, side to move, castling, en passant. */
const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');
const givesCheck = (san: string): boolean => /[+#]$/.test(san);

/**
 * The moves of a game (indices) that may never be Great, whatever their numbers:
 *  1. a move whose resulting position already occurred earlier in the game (same position, same side to move);
 *  2. a check that is not the first of an unbroken series of checks by the same player (the player's previous move
 *     gave check too): the first check is the idea, the rest are its execution (a perpetual, a king hunt).
 * Only Great is taken away; the plain mark stands.
 */
export function greatBlocked(moves: { fenBefore: string; fenAfter: string; san: string; color: string }[]): Set<number> {
  const out = new Set<number>();
  const seen = new Set<string>(moves.length ? [positionKey(moves[0].fenBefore)] : []);
  const lastCheck: Record<string, boolean> = {};
  moves.forEach((m, i) => {
    const key = positionKey(m.fenAfter);
    if (seen.has(key)) out.add(i);
    seen.add(key);
    const check = givesCheck(m.san);
    if (check && lastCheck[m.color]) out.add(i);
    lastCheck[m.color] = check;
  });
  return out;
}

// ---------- saved analyses ----------

/*
 * How the study's names map onto what a saved move stores:
 *   spec `P` (lines before the move)  = `lines` of this move (the deep pass), else built from bestUci / winBefore /
 *                                       bestMateIn / secondWin / secondBest
 *   spec `Q` (lines after the move)   = `lines` of the NEXT move (same position), else its winBefore / bestUci /
 *                                       bestMateIn, and this move's `refutation` as the line
 *   spec `mateBefore`                 = P[0].mate = `bestMateIn` (mover's view)
 *   spec `mateAfter`                  = -Q[0].mate = `mateIn` (mover's view; 0 here means the move gave checkmate,
 *                                       where the spec writes +1)
 *   spec `altWin` / `altMate`         = the best line not starting with the move played: the second line when the
 *                                       move was the engine's first choice (`secondWin`, `secondBest`), else the
 *                                       first line (`winBefore`, `bestMateIn`)
 *   spec `replyPv` (3+ half-moves)    = `refutation` (the deep line after the move, the opponent's reply first)
 *   spec `secondUci` / `secondSan`    = the second line's move in `lines`; only needed for deep moves, which have it
 *   spec `givesMaterial`              = not used: the sacrifice test (sacrificeOf) works it out on the line
 *   spec `isBest`                     = `bestUci === uci`
 *   spec `prevLoss`                   = the previous move's `loss`
 * The deep lines of both positions are used together or not at all, so a 250k line is never compared with a 1M
 * line ("never mix depths", spec §5).
 */

/** The rules' numbers of one saved move, and whether both of its positions had the deep look. */
export function savedFacts(moves: MoveRecord[], idx: number): { input: SpecialInput; deep: boolean } {
  const m = moves[idx];
  const prev = idx > 0 ? moves[idx - 1] : undefined;
  const next = moves[idx + 1];
  const base = { fenBefore: m.fenBefore, uci: m.uci, fenTwoAgo: prev?.fenBefore, prevUci: prev?.uci };
  const P = m.lines;
  if (P?.length && next?.lines?.length) {
    const Q = next.lines;
    const input = specialInput(m, { winBefore: P[0].win, winAfter: 100 - Q[0].win }, P, Q, prev);
    return { input: { ...input, ...base }, deep: true };
  }
  // the last move of a game: the position after it is not the start of a next move, so its number of the same depth
  // comes from the end itself, the deep line of the move played, or the final position's own deep look
  const end = P?.length && !next ? lastMoveAfter(m, P) : null;
  if (P?.length && end) {
    const input = specialInput(m, { winBefore: P[0].win, winAfter: end.win }, P, [], prev);
    delete input.mateAfter;
    if (end.mate !== undefined) input.mateAfter = end.mate;
    if (end.pv?.length) input.pvAfter = end.pv;
    return { input: { ...input, ...base }, deep: true };
  }
  // without both deep looks: the saved numbers
  const isBest = m.bestUci === undefined ? undefined : m.bestUci === m.uci;
  const input: SpecialInput = {
    ...base,
    winBefore: m.winBefore,
    winAfter: m.winAfter,
    // the mover played the engine's first choice: the mover's other choice is its second; otherwise it is its first
    altWin: isBest === undefined ? undefined : isBest ? m.secondWin : m.winBefore,
    ...(m.refutation?.length ? { pvAfter: m.refutation } : {}),
    ...(isBest !== undefined ? { isBest } : {}),
    ...(m.bestMateIn !== undefined ? { mateBefore: m.bestMateIn } : {}),
    ...(m.mateIn !== undefined ? { mateAfter: m.mateIn } : {}),
  };
  const altMate = isBest ? m.secondBest?.mateIn : isBest === false ? m.bestMateIn : undefined;
  if (altMate !== undefined) input.altMate = altMate;
  return { input, deep: false };
}

/**
 * The mover's number after the last move of a game, of the same depth as the deep lines before it (`P`), or null when
 * the saved data cannot give one (that move then gets no Brilliant and no Great):
 *  - the game ended there: checkmate (100), stalemate or another draw by rule (50) - exact, no search;
 *  - the move played is one of the deep lines before it: that line's value (not asked by withSpecials, which has the
 *    engine and takes the long look at the final position instead);
 *  - the final position had its own deep look (`deepWinAfter`, core/analyse.ts).
 * `pv` is the line after the move (the opponent's reply first), `mate` a forced mate from the mover's view (0 = mated).
 */
function lastMoveAfter(m: MoveRecord, P: EngineLine[], useLine = true): { win: number; mate?: number; pv?: string[] } | null {
  if (m.drawnEnd) return { win: 50 };
  try {
    const c = new Chess(m.fenAfter);
    if (c.isCheckmate()) return { win: 100, mate: 0 };
    if (c.isDraw()) return { win: 50 };
  } catch {
    return null;
  }
  const line = useLine ? P.find((l) => l.uci === m.uci) : undefined;
  if (line) return { win: line.win, mate: line.mate, pv: m.refutation?.length ? m.refutation : line.pv.slice(1) };
  if (m.deepWinAfter !== undefined) return { win: m.deepWinAfter, mate: m.mateIn, pv: m.refutation };
  return null;
}

// ---------- the deep Brilliant check ----------

/**
 * A Brilliant only stands when the Brilliant rule still holds at a search of this many nodes or more, on the engine the
 * game was analysed with. Measured: at 10 million nodes on Lite, about 1 in 5
 * of the moves picked by a shorter search no longer held. core/brilliant.ts runs the search and saves it on the move.
 */
export const BRILLIANT_CHECK = { nodes: 10_000_000 };

/** The saved check is deep enough to decide. */
export function isCheckDeep(c: BrilliantCheck | undefined): c is BrilliantCheck {
  return !!c && c.nodes >= BRILLIANT_CHECK.nodes;
}

/**
 * The rules' numbers of one saved move at the depth of its Brilliant check: worked out like savedFacts, on the check's
 * own lines, or on the analysis's own deep lines when they were already that deep (a check without lines). Null when the
 * move has no check deep enough.
 */
export function checkedFacts(moves: MoveRecord[], idx: number): SpecialInput | null {
  const m = moves[idx];
  const c = m.brilliantCheck;
  if (!isCheckDeep(c)) return null;
  if (!c.before) {
    const own = savedFacts(moves, idx);
    return own.deep ? own.input : null;
  }
  const P = c.before;
  if (!P.length) return null;
  // a draw by rule on the board at the end is worth 50, whatever a search says (decisions §8), and leaves no line after
  const drawn = !moves[idx + 1] && !!m.drawnEnd;
  const Q = drawn ? [] : c.after ?? [];
  let winAfter: number;
  if (drawn) winAfter = 50;
  else if (Q.length) winAfter = 100 - Q[0].win;
  else {
    // no line after the move: only right when the game ended with it (checkmate or stalemate)
    let end: Chess;
    try {
      end = new Chess(m.fenAfter);
    } catch {
      return null;
    }
    if (end.moves().length) return null;
    winAfter = end.isCheckmate() ? 100 : 50;
  }
  return specialInput(m, { winBefore: P[0].win, winAfter }, P, Q, idx > 0 ? moves[idx - 1] : undefined);
}

/**
 * The Brilliant or Great verdict of a saved move with the deep check applied (core/marks.ts and withSpecials): `input` is
 * the move's numbers at the analysis's own depth. A Brilliant stands only when its saved check holds, and its reason then
 * comes from the deeper look. Otherwise the move gets the mark it would have without the Brilliant rule: Great, or none
 * (its plain mark stays).
 */
export function checkedVerdict(moves: MoveRecord[], idx: number, input: SpecialInput): ReturnType<typeof judgeSpecial> {
  const verdict = judgeSpecial(input);
  if (verdict?.mark !== 'brilliant') return verdict;
  let held: ReturnType<typeof judgeSpecial> = null;
  try {
    const deep = checkedFacts(moves, idx);
    held = deep ? judgeSpecial(deep) : null;
  } catch {
    held = null; // a check the rules cannot read confirms nothing
  }
  return held?.mark === 'brilliant' ? held : judgeSpecial(input, { brilliant: false });
}

/**
 * The moves (indices) the Brilliant rule picks on a saved game's own numbers, asked exactly where core/marks.ts asks it
 * (both positions had the deep look, the move is not checkmate): the moves that need the deep check.
 */
export function brilliantCandidates(moves: MoveRecord[]): number[] {
  const out: number[] = [];
  moves.forEach((m, i) => {
    if (m.san.endsWith('#')) return; // a checkmate is never Brilliant (decisions §4b)
    try {
      const f = savedFacts(moves, i);
      if (f.deep && judgeSpecial(f.input)?.mark === 'brilliant') out.push(i);
    } catch {
      // a position the rules cannot read: no mark
    }
  });
  return out;
}

/**
 * Can the engine's best reply take something? A sacrifice has to be accepted at once, so when the saved
 * best reply is not a capture the engine need not be asked. When the best reply is not saved: ask.
 */
function replyMayTake(m: MoveRecord, next: MoveRecord | undefined): boolean {
  if (!next?.bestUci) return true;
  return !!takenBy(m.fenAfter, next.bestUci);
}

/** Asks the engine for its lines in a position: the long look (`deep`) or the quick one. */
export type SpecialLook = (fen: string, opts: { deep: boolean; lines: number }) => Promise<EngineLine[]>;

/**
 * Works the marks out for a saved analysis. Most moves are settled from the saved numbers alone.
 * The few that could be special get the engine: a quick look for its line after the move where that
 * is not saved, then the long look at both positions, which decides.
 */
export async function withSpecials(a: GameAnalysis, look: SpecialLook): Promise<GameAnalysis> {
  const found = new Map<number, { mark: SpecialMark; why: SpecialWhy; pv?: string[] }>();
  await Promise.all(a.moves.map(async (m, idx) => {
    const base = savedFacts(a.moves, idx).input;
    if (!mayBeSpecial(base)) return;
    // 1. the saved numbers (and the engine's line after the move): is it worth the long look?
    let pv = m.refutation?.length ? m.refutation : undefined;
    if (!pv && replyMayTake(m, a.moves[idx + 1])) pv = (await look(m.fenAfter, { deep: false, lines: 1 }))[0]?.pv;
    if (!looksSpecial({ ...base, pvAfter: pv })) return;
    // 2. the long look at both positions decides
    const beforeIsDeep = !!m.deep && !!m.lines?.length;
    const before = beforeIsDeep ? m.lines! : await look(m.fenBefore, { deep: true, lines: 2 });
    // the number after the move, of the same depth: the next move's deep lines, the end of the game (savedFacts'
    // lastMoveAfter), else the long look now - never the quick number saved on the move
    const next = a.moves[idx + 1];
    const end = next ? null : lastMoveAfter(m, before, false);
    let deepAfter: EngineLine[] = next?.lines?.length ? next.lines : [];
    if (!deepAfter.length && !end) deepAfter = await look(m.fenAfter, { deep: true, lines: 1 });
    if (!deepAfter.length && !end) return;   // no number of the same depth: no Brilliant, no Great
    const alt = before.find((l) => l.uci !== m.uci);
    const pvAfter = m.refutation?.length ? m.refutation : deepAfter.length ? deepAfter[0].pv : end?.pv;
    const input = specialInput(m, {
      winBefore: before[0]?.win ?? base.winBefore,
      winAfter: deepAfter.length ? 100 - deepAfter[0].win : end!.win,
    }, before, deepAfter, idx > 0 ? a.moves[idx - 1] : undefined);
    if (end) {
      delete input.mateAfter;
      if (end.mate !== undefined) input.mateAfter = end.mate;
    }
    // a Brilliant also needs the move's saved deep check (core/brilliant.ts adds it); without one it gets what it
    // would otherwise have
    const verdict = checkedVerdict(a.moves, idx, { ...input, altWin: alt?.win, altPv: alt?.pv, pvAfter });
    if (verdict) found.set(m.ply, { ...verdict, pv: pvAfter });
  }));
  // Great marks the idea, not its repetition
  const blocked = greatBlocked(a.moves);
  a.moves.forEach((m, i) => { if (blocked.has(i) && found.get(m.ply)?.mark === 'great') found.delete(m.ply); });
  const moves = a.moves.map((m) => {
    const { special: _mark, specialWhy: _why, ...rest } = m;
    const f = found.get(m.ply);
    if (!f) return rest;
    // the long look's line after the move is kept, so the reason can be shown and checked later
    return { ...rest, special: f.mark, specialWhy: f.why, ...(f.pv?.length && !rest.refutation?.length ? { refutation: f.pv } : {}) };
  });
  return { ...a, moves, specialVersion: SPECIAL_VERSION };
}

/** The marks of a saved analysis, by half-move number. Empty until they have been worked out with these rules. */
export function specialsOf(a: GameAnalysis | undefined | null): Map<number, SpecialMark> {
  const out = new Map<number, SpecialMark>();
  if (!a || a.specialVersion !== SPECIAL_VERSION) return out;
  for (const m of a.moves) if (m.special) out.set(m.ply, m.special);
  return out;
}

const PIECE_WORD: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/** "a bishop and a pawn" from piece letters. */
export function piecesInWords(letters: string): string {
  const words = letters.split('').map((l) => PIECE_WORD[l]).filter(Boolean).map((w) => `a ${w}`);
  if (words.length <= 1) return words[0] ?? 'nothing';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** One plain sentence saying why a move got its mark. `sayMove` puts a move (uci, played before the move) into words. */
export function specialReason(mark: SpecialMark, why: SpecialWhy | undefined, sayMove?: (uci: string) => string | undefined): string {
  if (mark === 'brilliant') {
    const gave = piecesInWords(why?.gave ?? '');
    const forWhat = why?.took ? ` for ${piecesInWords(why.took)}` : '';
    const tail = why?.outcome === 'mate'
      ? 'and it ends in checkmate'
      : why?.outcome === 'wins_more'
        ? 'and within four moves it wins more back than it gave'
        : 'and four moves later the engine still rates the position just as good';
    return `A real sacrifice: this gives up ${gave}${forWhat}, ${tail}.`;
  }
  const alt = why?.altUci ? sayMove?.(why.altUci) : undefined;
  if (why?.turned) return 'This move turned a worse position into a better one.';
  if (why?.altGap !== undefined && why.altGap >= SPECIAL.onlyMoveGap) {
    return `The only good move here: the next best${alt ? `, ${alt},` : ''} was ${Math.round(why.altGap)} points worse.`;
  }
  return 'This move turned a worse position into a better one.';
}
