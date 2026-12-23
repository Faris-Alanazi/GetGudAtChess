// Picks the moves for board-vision practice: a short stretch of one of the player's own games, both sides' moves.
// Usually the moves just before one of the player's real mistakes; otherwise a stretch from any part of a game.
// A stretch where a look has too much to find (more than four pieces) is too tiring to be useful: skipped.
// Look 2 (what is in danger) is only asked on a move the engine has checked and agrees with (server/vision):
// on the other moves of the stretch it is left out, and a stretch needs it on all but two of its moves.
import type { Color, GameAnalysis, GameRecord, VisionLook } from '../contracts/types';
import { answerOf, pictureOf, type Picture } from './vision';

/** Moves in one stretch: three of the player's and three of the opponent's. */
export const STRETCH_MOVES = 6;
/** The most pieces one look may ask for. */
const MAX_ANSWER = 4;

export interface StretchMove {
  ply: number;
  picture: Picture;
  isPlayer: boolean;
  loss: number;
  /** The looks asked on this move (look 2 only where the engine agrees). */
  looks: VisionLook[];
  /** Look 2 is left out on this move: why, in words. */
  dangerSkip?: string;
}

/** Is look 2 checked by the engine and agreed on this move? `skip` says why not, in words. */
export type DangerOk = (gameId: string, ply: number) => { ok: boolean; skip?: string };

export interface Stretch {
  id: string;                  // `${gameId}:${first ply}`
  gameId: string;
  viewer: Color;               // the player's colour in that game: their pieces are at the bottom
  playedAt: number;
  moves: StretchMove[];
  /** The last move is one of the player's real mistakes. */
  endsAtMistake: boolean;
  /** It holds a move the player got wrong before and is looking at again. */
  review: boolean;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The stretch of a game that starts at `from` (a ply), or null when it cannot be used for these looks. */
export function stretchAt(
  g: GameRecord, a: GameAnalysis, from: number, looks: VisionLook[], review = false, length = STRETCH_MOVES, dangerOk?: DangerOk,
): Stretch | null {
  const list = a.moves.filter((m) => m.ply >= from && m.ply < from + length);
  if (list.length < length) return null;
  // look 2 only on moves the engine agrees with: first a cheap count, before any picture is worked out
  const verdicts = list.map((m) => (looks.includes('danger') ? (dangerOk ? dangerOk(g.id, m.ply) : { ok: false }) : { ok: true }));
  if (looks.includes('danger') && verdicts.filter((v) => v.ok).length < length - 2) return null;
  const moves: StretchMove[] = [];
  let somethingToFind = 0;
  for (const [k, m] of list.entries()) {
    const picture = pictureOf(m.fenBefore, m.uci);
    if (!picture) return null;
    const moveLooks = verdicts[k].ok ? looks : looks.filter((l) => l !== 'danger');
    const sizes = moveLooks.map((l) => answerOf(picture, l).length);
    if (sizes.some((n) => n > MAX_ANSWER)) return null;
    if (sizes.some((n) => n > 0)) somethingToFind++;
    const sm: StretchMove = { ply: m.ply, picture, isPlayer: m.isPlayer, loss: m.loss, looks: moveLooks };
    if (!verdicts[k].ok && verdicts[k].skip) sm.dangerSkip = verdicts[k].skip;
    moves.push(sm);
  }
  // a stretch where nothing happens teaches nothing
  if (somethingToFind < Math.min(3, Math.ceil(length / 2))) return null;
  const last = list[list.length - 1];
  return {
    id: `${g.id}:${from}`, gameId: g.id, viewer: g.playerColor, playedAt: g.playedAt, moves,
    endsAtMistake: last.isPlayer && last.loss >= 10, review,
  };
}

export interface PickOptions {
  seed: number;
  looks: VisionLook[];
  /** Games not to use (the ones the player just did). */
  avoid?: Set<string>;
  /** Moves the player got wrong before, oldest first: the first usable one is looked at again. */
  due?: { gameId: string; ply: number }[];
  /** Moves in the stretch (default 6). */
  length?: number;
  /** The engine's check of look 2 (without it, look 2 is never asked). */
  dangerOk?: DangerOk;
}

/** One stretch for practice, or null when no analysed game has one. */
export function pickStretch(games: GameRecord[], analyses: Record<string, GameAnalysis>, opts: PickOptions): Stretch | null {
  const r = rng(opts.seed);
  const length = opts.length ?? STRETCH_MOVES;
  const byId = new Map(games.map((g) => [g.id, g]));
  // 1. a move the player got wrong before: the stretch that holds it, with that move in the middle
  for (const d of opts.due ?? []) {
    const g = byId.get(d.gameId);
    const a = analyses[d.gameId];
    if (!g || !a || opts.avoid?.has(g.id)) continue;
    // from the middle outwards: 3 moves before it, 2, 4, 1, 5, 0 for a stretch of six; the move itself for a single look
    const before = Array.from({ length }, (_, k) => k).sort((x, y) => Math.abs(x - length / 2) - Math.abs(y - length / 2) || x - y);
    for (const from of before.map((k) => d.ply - k)) {
      const s = from >= 1 ? stretchAt(g, a, from, opts.looks, true, length, opts.dangerOk) : null;
      if (s) return s;
    }
  }
  // 2. one of the player's games, the newest more often
  const pool = games.filter((g) => analyses[g.id] && !opts.avoid?.has(g.id)).sort((x, y) => y.playedAt - x.playedAt);
  for (let tries = 0; tries < 40 && pool.length; tries++) {
    const g = pool[Math.floor(r() * r() * pool.length)];
    const a = analyses[g.id];
    const last = a.moves.length;
    if (last < length + 6) continue;
    // usually: the moves just before one of the player's real mistakes, ending at the mistake itself
    const mistakes = a.moves.filter((m) => m.isPlayer && m.loss >= 10 && m.ply >= length + 4);
    let from: number;
    if (mistakes.length && r() < 0.6) {
      const m = mistakes[Math.floor(r() * mistakes.length)];
      from = m.ply - length + 1;
    } else {
      // otherwise anywhere after the first few moves
      from = 5 + Math.floor(r() * Math.max(1, last - length - 5));
    }
    const s = stretchAt(g, a, from, opts.looks, false, length, opts.dangerOk);
    if (s) return s;
  }
  return null;
}
