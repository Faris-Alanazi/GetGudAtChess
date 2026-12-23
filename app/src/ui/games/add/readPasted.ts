// Add a game by hand, "Paste the moves": a whole game (PGN) or just the moves ("1. e4 e5 2. Nf3 ..."). A game is read
// with the same parser as the analysis board's "Load the game" (core parseGame). When that fails, the text is played
// again one move at a time, to name the move that fails in plain words: "Move 12 for White, Nxe5, is not possible in
// this position." Games may start from a set-up position ([SetUp] and [FEN]); their moves keep their own numbers.
import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { ParsedGame, Termination } from '../../../contracts/types';
import { parseGame } from '../../../core';
import { positionProblem } from '../../play/helpers';

export type PgnResult = '1-0' | '0-1' | '1/2-1/2';

export interface PastedMove { san: string; uci: string; fenBefore: string; fenAfter: string; clock?: number }

export interface PastedGame {
  startFen: string;
  moves: PastedMove[];
  /** From the game's own lines, when it has them ("?" counts as none). */
  white?: string;
  black?: string;
  date?: string;                    // "YYYY-MM-DD"
  timeControl?: string;             // "600+5"
  /** The result written in the game, or else the one on the board (checkmate, stalemate, a draw by rule). */
  result?: PgnResult;
  /** How the game ended on the board, when it did. */
  ended?: Termination;
}

export type ReadGame = { ok: true; game: PastedGame } | { ok: false; message: string };

export const EMPTY_MESSAGE = 'Paste a game first.';
export const NO_MOVES_MESSAGE = 'No moves were found. Paste the moves, like 1. e4 e5 2. Nf3.';
export const BAD_START_MESSAGE = 'The starting position (FEN) in the game is not valid.';

const RESULTS: Record<string, PgnResult> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '1/2-1/2', '½-½': '1/2-1/2' };
const HEADER_LINE = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/;
/** Looks like a move (a piece letter, squares, castling), whether or not it can be played. */
const MOVE_LIKE = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=?[QRBNqrbn])?|[a-h][1-8]-?x?[a-h][1-8][qrbnQRBN]?|O-O(?:-O)?)[+#]?$/;
const FIGURINES: Record<string, string> = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };

/** A header's value, or undefined for an empty or unknown one ("?", "????.??.??", "-"). */
function known(v: string | undefined): string | undefined {
  const t = (v ?? '').trim();
  return !t || /^[?.\-*]+$/.test(t) ? undefined : t;
}

/** "2026.12.18" to "2026-12-18"; anything else (a date with question marks) is no date. */
function dateOf(v: string | undefined): string | undefined {
  const m = /^(\d{4})[.\-/](\d{2})[.\-/](\d{2})$/.exec((v ?? '').trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

/** The result on the board after these moves, and how it ended: checkmate, stalemate or a draw by rule. */
function boardEnd(startFen: string, uci: string[]): { result?: PgnResult; ended?: Termination } {
  const c = new Chess(startFen);
  try {
    for (const u of uci) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  } catch {
    return {};
  }
  if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', ended: 'checkmate' };
  if (c.isStalemate()) return { result: '1/2-1/2', ended: 'stalemate' };
  if (c.isInsufficientMaterial()) return { result: '1/2-1/2', ended: 'insufficient' };
  if (c.isThreefoldRepetition()) return { result: '1/2-1/2', ended: 'repetition' };
  if (c.isDrawByFiftyMoves()) return { result: '1/2-1/2', ended: 'other' };
  return {};
}

function finish(startFen: string, moves: PastedMove[], h: Record<string, string | undefined>, written?: PgnResult): PastedGame {
  const board = boardEnd(startFen, moves.map((m) => m.uci));
  const white = known(h.White);
  const black = known(h.Black);
  const date = dateOf(h.Date);
  const timeControl = known(h.TimeControl);
  const result = written ?? RESULTS[(h.Result ?? '').trim()] ?? board.result;
  return {
    startFen,
    moves,
    ...(white ? { white } : {}),
    ...(black ? { black } : {}),
    ...(date ? { date } : {}),
    ...(timeControl ? { timeControl } : {}),
    ...(result ? { result } : {}),
    ...(board.ended ? { ended: board.ended } : {}),
  };
}

function fromParsed(p: ParsedGame): PastedGame {
  const moves = p.moves.map((m) => ({ san: m.san, uci: m.uci, fenBefore: m.fenBefore, fenAfter: m.fenAfter, ...(m.clock !== undefined ? { clock: m.clock } : {}) }));
  return finish(p.startFen, moves, p.headers);
}

/** The words of the moves: comments, side lines, signs ($1) and move numbers left out. */
function movesText(text: string): string[] {
  const flat = text.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let out = '';
  let depth = 0;
  for (const ch of flat) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out
    .replace(/\$\d+/g, ' ')
    .replace(/(^|\s)\d+\s*(?:\.+|…)/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** A word as the move parser wants it: piece symbols as letters, castling with the letter O, no ! or ?. */
function tidy(word: string): string {
  let w = [...word].map((ch) => FIGURINES[ch] ?? ch).join('');
  w = w.replace(/[!?]+$/, '');
  if (/^[0O]-[0O]-[0O][+#]?$/i.test(w)) return `O-O-O${w.slice(5)}`;
  if (/^[0O]-[0O][+#]?$/i.test(w)) return `O-O${w.slice(3)}`;
  return w;
}

/** Plays the text one move at a time from its start, naming the first move that cannot be played. */
function replay(text: string): ReadGame {
  const headers: Record<string, string> = {};
  const body: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const h = HEADER_LINE.exec(line);
    if (h) headers[h[1]] = h[2].replace(/\\(.)/g, '$1');
    else body.push(line);
  }
  const fen = known(headers.FEN);
  const startFen = fen ?? DEFAULT_POSITION;
  if (fen && positionProblem(fen)) return { ok: false, message: BAD_START_MESSAGE };
  let c: Chess;
  try {
    c = new Chess(startFen);
  } catch {
    return { ok: false, message: BAD_START_MESSAGE };
  }
  const moves: PastedMove[] = [];
  let written: PgnResult | undefined;
  for (const word of movesText(body.join('\n'))) {
    if (word === '*') break;
    if (RESULTS[word]) {
      written = RESULTS[word];
      break;
    }
    const san = tidy(word);
    if (!san || /^e\.?p\.?$/i.test(san)) continue;
    const fenBefore = c.fen();
    // a small piece letter ("nf3") is read as the capital one; a small b stays a pawn on the b-file
    const tries = /^[nrqk][a-h1-8x]/.test(san) ? [san, san[0].toUpperCase() + san.slice(1)] : [san];
    let played = null;
    for (const t of tries) {
      try {
        played = c.move(t);
        break;
      } catch {
        /* try the next spelling */
      }
    }
    if (!played) {
      const num = Number(fenBefore.split(' ')[5]) || 1;
      const side = fenBefore.split(' ')[1] === 'b' ? 'Black' : 'White';
      const looks = tries.some((t) => MOVE_LIKE.test(t));
      return { ok: false, message: `Move ${num} for ${side}, ${san}, ${looks ? 'is not possible in this position' : 'is not a chess move'}.` };
    }
    moves.push({ san: played.san, uci: played.from + played.to + (played.promotion ?? ''), fenBefore, fenAfter: c.fen() });
  }
  if (!moves.length) return { ok: false, message: NO_MOVES_MESSAGE };
  return { ok: true, game: finish(startFen, moves, headers, written) };
}

/** Reads a pasted game: the game, or what is wrong with it in plain words. */
export function readPastedGame(text: string): ReadGame {
  const t = text.trim();
  if (!t) return { ok: false, message: EMPTY_MESSAGE };
  let parsed: ParsedGame | null = null;
  try {
    parsed = parseGame(t);
  } catch {
    parsed = null;
  }
  if (parsed && parsed.moves.length) {
    if (parsed.startFen !== DEFAULT_POSITION && positionProblem(parsed.startFen)) return { ok: false, message: BAD_START_MESSAGE };
    return { ok: true, game: fromParsed(parsed) };
  }
  return replay(t);
}
