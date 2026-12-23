import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { Color, GameRecord, ParsedGame, ParsedMove, Result, Speed, Termination } from '../contracts/types';

/** "1:02:03.4" or "2:59" to seconds. */
export function clockToSeconds(text: string): number | undefined {
  const parts = text.trim().split(':').map(Number);
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n))) return undefined;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** The `[%clk ...]` value following each move of the main line, in move order. */
function clocksFromMovetext(pgn: string): { sanCount: number; clocks: (number | undefined)[] } {
  const body = pgn
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('['))
    .join('\n');
  const re = /\{[^}]*\}|\(|\)|;[^\n]*|\$\d+|\d+\.+|[^\s{}()$;]+/g;
  const clocks: (number | undefined)[] = [];
  let sanCount = 0;
  let depth = 0;
  for (const m of body.matchAll(re)) {
    const tok = m[0];
    if (tok === '(') { depth++; continue; }
    if (tok === ')') { depth = Math.max(0, depth - 1); continue; }
    if (depth > 0) continue;
    if (tok.startsWith('{')) {
      const c = /\[%clk\s+([0-9:.]+)\]/.exec(tok);
      if (c && sanCount > 0) clocks[sanCount - 1] = clockToSeconds(c[1]);
      continue;
    }
    if (tok.startsWith(';') || tok.startsWith('$') || /^\d+\.+$/.test(tok)) continue;
    if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') continue;
    sanCount++;
  }
  return { sanCount, clocks };
}

function fenFullmove(fen: string): number {
  const n = Number(fen.split(' ')[5]);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function parseGame(pgn: string): ParsedGame {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const startFen = headers.FEN && headers.FEN.trim() ? headers.FEN.trim() : DEFAULT_POSITION;
  const hist = chess.history({ verbose: true });
  const { sanCount, clocks } = clocksFromMovetext(pgn);
  const useClocks = sanCount === hist.length;
  const firstPly = new Chess(startFen).turn() === 'w' ? 1 : 2;
  const startMove = fenFullmove(startFen);
  const moves: ParsedMove[] = hist.map((mv, i) => ({
    ply: i + firstPly + (startMove - 1) * 2,
    moveNumber: fenFullmove(mv.before),
    color: mv.color === 'w' ? 'white' : 'black',
    san: mv.san,
    uci: mv.from + mv.to + (mv.promotion ?? ''),
    fenBefore: mv.before,
    fenAfter: mv.after,
    clock: useClocks ? clocks[i] : undefined,
  }));
  return { headers, startFen, moves };
}

export function parseTimeControl(tc: string): { baseSeconds: number; incrementSeconds: number } {
  const t = (tc ?? '').trim();
  if (t.includes('/')) {
    // daily games: "1/259200" = one move per N seconds
    const per = Number(t.split('/')[1]);
    return { baseSeconds: Number.isFinite(per) ? per : 0, incrementSeconds: 0 };
  }
  const [b, i] = t.split('+');
  const base = Number(b);
  const inc = Number(i ?? 0);
  return {
    baseSeconds: Number.isFinite(base) ? base : 0,
    incrementSeconds: Number.isFinite(inc) ? inc : 0,
  };
}

const LOSS_CODES = new Set(['checkmated', 'resigned', 'timeout', 'abandoned', 'lose']);

function terminationFromCode(code: string): Termination {
  switch (code) {
    case 'checkmated': return 'checkmate';
    case 'resigned': return 'resignation';
    case 'timeout': return 'timeout';
    case 'abandoned': return 'abandoned';
    case 'stalemate': return 'stalemate';
    case 'repetition': return 'repetition';
    case 'insufficient':
    case 'timevsinsufficient': return 'insufficient';
    case 'agreed': return 'agreement';
    default: return 'other';
  }
}

/** Opening name and family from a chess.com ECOUrl such as ".../openings/Scandinavian-Defense-2.exd5". */
export function openingFromEcoUrl(url: string | undefined): { openingName?: string; openingFamily?: string } {
  if (!url) return {};
  let last = url.split('?')[0].split('/').filter(Boolean).pop() ?? '';
  try { last = decodeURIComponent(last); } catch { /* keep raw */ }
  // a few chess.com addresses glue the moves on with "..." ("London-System...4.e3-Bf5"): that ends the name too
  const tokens = last.split(/-|\.\.\./).filter(Boolean);
  const cut = tokens.findIndex((t) => /^\d/.test(t));
  const nameTokens = cut === -1 ? tokens : tokens.slice(0, cut);
  if (nameTokens.length === 0) return {};
  const openingName = nameTokens.join(' ');
  const kw = nameTokens.findIndex((t) => /^(Opening|Defense|Game|Gambit|Attack|System)$/.test(t));
  const openingFamily = kw === -1 ? openingName : nameTokens.slice(0, kw + 1).join(' ');
  return { openingName, openingFamily };
}

type RawSide = { username?: unknown; rating?: unknown; result?: unknown };
const SPEEDS: Speed[] = ['bullet', 'blitz', 'rapid', 'daily'];

export function chesscomGameToRecord(raw: unknown, username: string): GameRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  if (g.rules !== 'chess' || typeof g.pgn !== 'string') return null;
  const white = (g.white ?? {}) as RawSide;
  const black = (g.black ?? {}) as RawSide;
  const me = username.trim().toLowerCase();
  const wName = String(white.username ?? '');
  const bName = String(black.username ?? '');
  let playerColor: Color;
  if (wName.toLowerCase() === me) playerColor = 'white';
  else if (bName.toLowerCase() === me) playerColor = 'black';
  else return null;

  let parsed: ParsedGame;
  try { parsed = parseGame(g.pgn); } catch { return null; }
  if (parsed.moves.length === 0) return null;

  const mine = playerColor === 'white' ? white : black;
  const theirs = playerColor === 'white' ? black : white;
  const myCode = String(mine.result ?? '');
  const theirCode = String(theirs.result ?? '');
  const result: Result = myCode === 'win' ? 'win' : LOSS_CODES.has(myCode) ? 'loss' : 'draw';
  const termination = terminationFromCode(result === 'win' ? theirCode : myCode);

  const timeControl = String(g.time_control ?? parsed.headers.TimeControl ?? '');
  const { baseSeconds, incrementSeconds } = parseTimeControl(timeControl);
  const speed = SPEEDS.includes(g.time_class as Speed) ? (g.time_class as Speed) : 'rapid';
  const ecoUrl = parsed.headers.ECOUrl ?? (typeof g.eco === 'string' ? g.eco : undefined);
  const rating = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  // chess.com's own accuracy, only there when the game was reviewed on chess.com
  const acc = (g.accuracies ?? null) as { white?: unknown; black?: unknown } | null;
  const accOf = (c: Color) => rating(acc?.[c]);
  const chesscomAccuracy = acc && accOf(playerColor) !== undefined && accOf(playerColor === 'white' ? 'black' : 'white') !== undefined
    ? { player: accOf(playerColor)!, opponent: accOf(playerColor === 'white' ? 'black' : 'white')! }
    : undefined;

  return {
    id: String(g.uuid ?? g.url ?? ''),
    source: 'chesscom',
    url: typeof g.url === 'string' ? g.url : undefined,
    pgn: g.pgn,
    playedAt: Number(g.end_time ?? 0) * 1000,
    timeControl,
    baseSeconds,
    incrementSeconds,
    speed,
    rated: g.rated === true,
    playerColor,
    playerName: playerColor === 'white' ? wName : bName,
    opponentName: playerColor === 'white' ? bName : wName,
    playerRating: rating(mine.rating),
    opponentRating: rating(theirs.rating),
    result,
    termination,
    plyCount: parsed.moves.length,
    eco: parsed.headers.ECO || undefined,
    ...openingFromEcoUrl(ecoUrl),
    ...(chesscomAccuracy ? { chesscomAccuracy } : {}),
  };
}

function fmtClock(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s - h * 3600 - m * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10 + 1e-6);
  const ss = String(whole).padStart(2, '0') + (tenth > 0 ? `.${tenth}` : '');
  return `${h}:${String(m).padStart(2, '0')}:${ss}`;
}

function fmtDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** A PGN for a game played inside the app (or added by hand: `event` and `site` then say so), with clock comments when known. */
export function makeAppPgn(o: {
  white: string; black: string; result: '1-0' | '0-1' | '1/2-1/2'; timeControl: string; date: Date;
  moves: { san: string; clock?: number }[]; termination?: string; startFen?: string; event?: string; site?: string;
}): string {
  const headers: [string, string][] = [
    ['Event', o.event ?? 'GetGudAtChess game'],
    ['Site', o.site ?? 'Local'],
    ['Date', fmtDate(o.date)],
    ['White', o.white],
    ['Black', o.black],
    ['Result', o.result],
    ['TimeControl', o.timeControl],
  ];
  if (o.termination) headers.push(['Termination', o.termination]);
  if (o.startFen && o.startFen !== DEFAULT_POSITION) {
    headers.push(['SetUp', '1'], ['FEN', o.startFen]);
  }
  const startFen = o.startFen ?? DEFAULT_POSITION;
  let moveNo = fenFullmove(startFen);
  let whiteToMove = startFen.split(' ')[1] !== 'b';
  const parts: string[] = [];
  o.moves.forEach((m, i) => {
    if (whiteToMove) parts.push(`${moveNo}.`);
    else if (i === 0) parts.push(`${moveNo}...`);
    parts.push(m.san);
    if (m.clock !== undefined) parts.push(`{[%clk ${fmtClock(m.clock)}]}`);
    if (!whiteToMove) moveNo++;
    whiteToMove = !whiteToMove;
  });
  parts.push(o.result);
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return headers.map(([k, v]) => `[${k} "${esc(v)}"]`).join('\n') + '\n\n' + parts.join(' ') + '\n';
}
