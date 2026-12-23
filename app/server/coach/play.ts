// A game in progress on the Play page: the server replays it and works out the engine's facts about his last move (no model,
// no cost). The page's check of every move and the lesson at a stop both live on these facts.
import type { EngineLine, GameRecord, ParsedGame, ParsedMove } from '../../src/contracts/types';
import { ENGINE } from '../../src/contracts/config';
import { nullMoveFen } from '../../src/core/board';
import { forcingWins, moveDanger, wasLooseBefore } from '../../src/core/checks';
import { judgeSpecial, looksSpecial, type SpecialInput } from '../../src/core/special';
import type { MoveFacts, PlayContext, SlipTheme } from '../../src/coach/protocol';
import { playLine, playMove, validFen } from './check';
import type { CoachEngine } from './nodeEngine';

const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const r1 = (n: number) => Math.round(n * 10) / 10;
const sideOf = (fen: string): 'white' | 'black' => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

export class PlayInputError extends Error {}

/** Checks a game in progress sent by the browser and replays it. Throws on anything odd. */
export function parsePlay(raw: unknown): PlayContext {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (!validFen(p.startFen)) throw new PlayInputError('The game has a bad start position.');
  const moves = p.moves;
  if (!Array.isArray(moves) || moves.length > 600 || moves.some((m) => typeof m !== 'string' || !UCI_RE.test(m))) {
    throw new PlayInputError('The game has a bad move list.');
  }
  if (p.playerColor !== 'white' && p.playerColor !== 'black') throw new PlayInputError('The game has no player colour.');
  const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
  const ctx: PlayContext = {
    startFen: p.startFen, moves: moves as string[], playerColor: p.playerColor,
    level: int(p.level, 20),
  };
  const r = playLine(ctx.startFen, ctx.moves);
  if (!r.ok) throw new PlayInputError(`Move ${r.index + 1} of the game is not legal.`);
  return ctx;
}

/** The game in progress as a parsed game, so the coach's tools can work with it. */
export function playGame(p: PlayContext): { parsed: ParsedGame; game: GameRecord } {
  const r = playLine(p.startFen, p.moves);
  if (!r.ok) throw new PlayInputError('The game is not legal.');
  const moves: ParsedMove[] = r.moves.map((m, i) => ({
    ply: i + 1,
    moveNumber: Number(m.fenBefore.split(' ')[5]) || 1,
    color: sideOf(m.fenBefore),
    san: m.san,
    uci: m.uci,
    fenBefore: m.fenBefore,
    fenAfter: m.fenAfter,
  }));
  const game = {
    id: 'live', source: 'app', pgn: '', playedAt: Date.now(), timeControl: '-', baseSeconds: 0, incrementSeconds: 0,
    speed: 'rapid', rated: false, playerColor: p.playerColor, playerName: 'You', opponentName: `the bot (level ${p.level})`,
    result: 'draw', termination: 'other', plyCount: moves.length, coached: true,
  } as unknown as GameRecord;
  return { parsed: { headers: {}, startFen: p.startFen, moves }, game };
}

// ---------- the facts about one move ----------

/** A position the Brilliant and Great rules cannot read gets no mark. */
function safely<T>(f: () => T, otherwise: T): T {
  try {
    return f();
  } catch {
    return otherwise;
  }
}

/** Half-moves of an engine line that are kept: the reasons look at nine (core/why.ts). */
const LINE_LENGTH = 10;
const factsCache = new Map<string, MoveFacts>();
/** How many positions each cached answer looked at: a harder look answers an easier request too. */
const factsNodes = new Map<string, number>();

/**
 * How hard the Play page checks each of the player's moves (Settings): at most about 3 seconds
 * a move, 15 to 20 deep. Standard is Game Review's long look at Standard (1M positions: about 1.1 s each way on
 * Lite, depth 16 to 19, measured); Fast is the quick look it used before (about 0.4 s each way).
 */
export const PLAY_CHECK_NODES = { fast: ENGINE.exploreNodes, standard: ENGINE.pass2Nodes } as const;
export type PlayCheck = keyof typeof PLAY_CHECK_NODES;
export const playCheckOf = (raw: unknown): PlayCheck => (raw === 'fast' ? 'fast' : 'standard');

/**
 * No look at a move takes longer than this, however busy the computer is (on a full one a check once took 51
 * seconds and the game stood still). With the two looks of a check: "at most about 3 seconds a move".
 */
export const PLAY_LOOK_MS = 1500;
/** Brilliant and Great are only given when a look came this deep: one cut short by the clock proves nothing. */
const SPECIAL_DEPTH = 14;

/**
 * The looks at the positions before his moves. The page asks for one as soon as it is his turn (prepareLook), so it is
 * done while he thinks, and after his move only the second look is left to wait for.
 */
const looksBefore = new Map<string, { nodes: number; lines: Promise<EngineLine[]> }>();
export function lookBefore(engine: CoachEngine, fen: string, nodes: number): Promise<EngineLine[]> {
  const hit = looksBefore.get(fen);
  if (hit && hit.nodes >= nodes) return hit.lines;
  const lines = engine.analyse(fen, nodes, 3, undefined, PLAY_LOOK_MS);
  looksBefore.set(fen, { nodes, lines });
  // a look that failed is not kept: the next one asks again
  lines.catch(() => { if (looksBefore.get(fen)?.lines === lines) looksBefore.delete(fen); });
  if (looksBefore.size > 60) looksBefore.delete(looksBefore.keys().next().value!);
  return lines;
}

/** It is his turn in this position: the engine looks at it now. Nobody waits for the answer. */
export function prepareLook(engine: CoachEngine, fen: unknown, nodes: number = PLAY_CHECK_NODES.standard): void {
  if (!validFen(fen)) throw new PlayInputError('That position is not valid.');
  lookBefore(engine, fen, nodes).catch(() => { /* the check after his move asks again */ });
}

/** What kind of slip a move was, from the board alone. */
export function classifyTheme(fenBefore: string, uci: string, bestUci: string | undefined): SlipTheme {
  const d = moveDanger(fenBefore, uci);
  if (d?.kind === 'mate') return 'allowed_mate';
  if (bestUci && bestUci !== uci && forcingWins(fenBefore).includes(bestUci)) return 'missed_shot';
  if (d) {
    const flipped = nullMoveFen(fenBefore);
    const threatBefore = !!flipped && forcingWins(flipped).includes(d.uci);
    return threatBefore || wasLooseBefore(fenBefore, uci, d.uci) ? 'missed_threat' : 'hung_piece';
  }
  return 'quiet_mistake';
}

/** The engine's facts about playing `uci` in `fenBefore`. Cached, so the lesson at a stop costs no engine time. */
export async function factsFor(
  engine: CoachEngine, fenBefore: string, uci: string, ply: number,
  /** The move before this one and the position it was played in (to tell a plain recapture). */
  prev?: { fenBefore: string; uci: string },
  /** positions the engine looks at, each way (PLAY_CHECK_NODES) */
  nodes: number = ENGINE.exploreNodes,
): Promise<MoveFacts> {
  const key = `${fenBefore}|${uci}`;
  const hit = factsCache.get(key);
  if (hit && (factsNodes.get(key) ?? 0) >= nodes) return { ...hit, ply };
  const played = playMove(fenBefore, uci);
  if (!played) throw new PlayInputError('That move is not legal.');
  const before = await lookBefore(engine, fenBefore, nodes);
  const after = await engine.analyse(played.fenAfter, nodes, 1, undefined, PLAY_LOOK_MS);
  const winBefore = before[0]?.win ?? 50;
  let winAfter: number;
  if (!after.length) winAfter = /#/.test(played.san) ? 100 : 50;
  else winAfter = 100 - after[0].win;
  const isBest = before[0]?.uci === played.uci;
  const loss = isBest ? 0 : Math.max(0, winBefore - winAfter);
  const decided = winBefore >= 95 || winBefore <= 5;
  const second = before.find((l) => l.uci !== before[0]?.uci);
  const rec = {
    ply, san: played.san, uci: played.uci, fenBefore, fenAfter: played.fenAfter,
    winBefore: r1(winBefore), winAfter: r1(winAfter), loss: r1(loss),
    bestUci: before[0]?.uci, bestSan: before[0]?.san, secondWin: second ? r1(second.win) : undefined,
    decided,
    // The engine's best reply: the move that punishes the player's move.
    punishUci: after[0]?.uci, punishSan: after[0]?.san,
    // what the reason of a mistake is worked out from (core/why.ts)
    lines: before.map((l) => ({ uci: l.uci, win: r1(l.win), pv: l.pv.slice(0, LINE_LENGTH) })),
    reply: after[0]?.pv.slice(0, LINE_LENGTH) ?? [],
  };
  // Brilliant or Great (the rules are in core/special.ts). A move that looks special on these quick numbers
  // keeps its mark only if the engine's long look at both positions agrees.
  const alt = before.find((l) => l.uci !== played.uci);
  const input: SpecialInput = {
    fenBefore, uci: played.uci, winBefore, winAfter, altWin: alt?.win, altPv: alt?.pv, pvAfter: after[0]?.pv,
    fenTwoAgo: prev?.fenBefore, prevUci: prev?.uci,
  };
  let special: MoveFacts['special'] = null;
  if (safely(() => looksSpecial(input), false)) {
    // the first look was already the long one (Standard): no need to look again
    const long = nodes >= ENGINE.pass2Nodes;
    const before2 = long ? before : await engine.analyse(fenBefore, ENGINE.pass2Nodes, 2, undefined, 2 * PLAY_LOOK_MS);
    const after2 = long ? after : await engine.analyse(played.fenAfter, ENGINE.pass2Nodes, 1, undefined, 2 * PLAY_LOOK_MS);
    const alt2 = before2.find((l) => l.uci !== played.uci);
    const winAfter2 = after2.length ? 100 - after2[0].win : winAfter;
    const deep = [before2, after2].every((l) => !l.length || l[0].depth >= SPECIAL_DEPTH || l[0].mate !== undefined);
    special = !deep ? null : safely(() => judgeSpecial({
      ...input, winBefore: before2[0]?.win ?? winBefore, altWin: alt2?.win, altPv: alt2?.pv, winAfter: winAfter2, pvAfter: after2[0]?.pv,
    }), null)?.mark ?? null;
  }
  const facts: MoveFacts = { ...rec, special, theme: loss >= 10 ? classifyTheme(fenBefore, played.uci, before[0]?.uci) : null };
  factsCache.set(key, facts);
  factsNodes.set(key, nodes);
  if (factsCache.size > 300) {
    const oldest = factsCache.keys().next().value!;
    factsCache.delete(oldest);
    factsNodes.delete(oldest);
  }
  return facts;
}

/** The facts about the player's last move in a game in progress. */
export async function lastMoveFacts(engine: CoachEngine, p: PlayContext, nodes: number = PLAY_CHECK_NODES.standard): Promise<MoveFacts> {
  const { parsed } = playGame(p);
  const last = parsed.moves.at(-1);
  if (!last) throw new PlayInputError('No move has been played yet.');
  if (last.color !== p.playerColor) throw new PlayInputError('The last move was not yours.');
  return factsFor(engine, last.fenBefore, last.uci, last.ply, parsed.moves.at(-2), nodes);
}
