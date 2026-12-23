// Worldwide move numbers (the Lichess opening explorer): for a position, how often players played each move from
// it and how those games ended. The filter: Lichess players rated 1000 to 1800 (a rating
// on Lichess is a few hundred points higher than the same player's on chess.com), blitz and rapid games.
// - Lichess wants a personal key (a free token) for these numbers. It is kept with the app's other keys
//   (LICHESS_TOKEN in the keys file, saved from Settings); it never goes to the page.
// - Every answer is kept in local-data/explorer: each position is asked once (the numbers change slowly).
// - Lichess asks for one request at a time and a full minute's pause after "too many requests" (HTTP 429).
// - A request carries the position and a plain program name only: nothing about the player.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { WORLD_TOP, noWorld, type WorldAnswer, type WorldMove } from '../../src/contracts/explorer';
import { dataRoot } from '../coach/data';
import { getKey, hasKey, setAppRoot } from '../coach/env';

const BASE = 'https://explorer.lichess.ovh/lichess';
export const WORLD_QUERY = { variant: 'standard', speeds: 'blitz,rapid', ratings: '1000,1200,1400,1600', moves: String(WORLD_TOP), topGames: '0', recentGames: '0' };
const AGENT = 'chess-coach-local';
const KEEP_MS = 120 * 24 * 3600_000;
const PAUSE_MS = 60_000;

/** The part of a FEN that makes the position: pieces, side to move, castling, en passant. */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

const FEN_RE = /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7} [wb] (-|K?Q?k?q?) (-|[a-h][36])( \d+ \d+)?$/;
export function validFen(fen: string): boolean {
  const f = fen.trim();
  return f.length < 100 && FEN_RE.test(f);
}

/** Lichess's reply, as the app keeps it: counts as whole numbers, moves most played first. */
// Lichess writes castling as the king taking its own rook (e1h1); the app's boards write the king's own move (e1g1)
const CASTLE: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
const uciOf = (uci: string, san: string): string => (san.startsWith('O-O') && CASTLE[uci]) || uci;

export function answerOf(j: unknown): WorldAnswer {
  const o = (j ?? {}) as { white?: unknown; draws?: unknown; black?: unknown; moves?: unknown; opening?: { eco?: unknown; name?: unknown } | null };
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const moves: WorldMove[] = (Array.isArray(o.moves) ? o.moves : [])
    .map((m) => {
      const x = (m ?? {}) as Record<string, unknown>;
      const white = n(x.white);
      const draws = n(x.draws);
      const black = n(x.black);
      const san = String(x.san ?? '');
      return { uci: uciOf(String(x.uci ?? ''), san), san, games: white + draws + black, white, draws, black };
    })
    .filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.uci) && m.san.length > 0 && m.games > 0)
    .sort((a, b) => b.games - a.games);
  const white = n(o.white);
  const draws = n(o.draws);
  const black = n(o.black);
  const name = typeof o.opening?.name === 'string' ? o.opening.name : '';
  return {
    status: 'ok', games: white + draws + black, white, draws, black, moves,
    ...(name ? { opening: { eco: typeof o.opening?.eco === 'string' ? o.opening.eco : '', name } } : {}),
  };
}

// one request at a time, as Lichess asks
let queue: Promise<unknown> = Promise.resolve();
let pausedUntil = 0;
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
const realFetch: Fetch = (url, init) => fetch(url, init);
let ask: Fetch = realFetch;
/** Tests: a stand-in for the network (null: the real one). Also ends a pause. */
export function setWorldFetch(f: Fetch | null): void {
  ask = f ?? realFetch;
  pausedUntil = 0;
}

const fileOf = (key: string) => path.join(dataRoot(), 'explorer', `${createHash('sha1').update(key).digest('hex')}.json`);

async function kept(key: string): Promise<WorldAnswer | null> {
  try {
    const j = JSON.parse(await readFile(fileOf(key), 'utf8')) as { at?: number; key?: string; answer?: WorldAnswer };
    return j.key === key && j.answer?.status === 'ok' && typeof j.at === 'number' && Date.now() - j.at < KEEP_MS ? j.answer : null;
  } catch {
    return null;
  }
}

async function keep(key: string, answer: WorldAnswer): Promise<void> {
  const file = fileOf(key);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify({ at: Date.now(), key, answer }));
  await rename(tmp, file);
}

/** The worldwide numbers for a position: the kept answer, else one question to Lichess. */
export async function worldFor(fen: string): Promise<WorldAnswer> {
  const key = positionKey(fen);
  const old = await kept(key);
  if (old) return old;
  const token = getKey('LICHESS_TOKEN');
  if (!token) return noWorld('no-key');
  return inLine(async () => {
    const meanwhile = await kept(key); // asked by an earlier request in the line
    if (meanwhile) return meanwhile;
    if (Date.now() < pausedUntil) return noWorld('busy');
    let r: Response;
    try {
      const q = new URLSearchParams({ ...WORLD_QUERY, fen: `${key} 0 1` });
      r = await ask(`${BASE}?${q}`, {
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      return noWorld('offline');
    }
    if (r.status === 429) {
      pausedUntil = Date.now() + PAUSE_MS;
      return noWorld('busy');
    }
    if (r.status === 401 || r.status === 403) return noWorld('refused');
    if (!r.ok) return noWorld('offline');
    let answer: WorldAnswer;
    try {
      answer = answerOf(await r.json());
    } catch {
      return noWorld('offline');
    }
    await keep(key, answer).catch(() => undefined);
    return answer;
  });
}

/** GET /api/explorer?fen=… (the numbers) and GET /api/explorer/status (is a Lichess key set). */
export async function handleExplorer(req: IncomingMessage, res: ServerResponse, appRoot: string): Promise<boolean> {
  const url = new URL(req.url ?? '', 'http://localhost');
  if (url.pathname !== '/api/explorer' && url.pathname !== '/api/explorer/status') return false;
  setAppRoot(appRoot);
  const send = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
    return true;
  };
  if (req.method !== 'GET') return send(405, { error: 'Not allowed.' });
  if (url.pathname === '/api/explorer/status') return send(200, { lichessKey: hasKey('LICHESS_TOKEN') });
  const fen = url.searchParams.get('fen') ?? '';
  if (!validFen(fen)) return send(400, { error: 'That is not a position.' });
  return send(200, await worldFor(fen));
}
