// A game against the bot that is not over, saved after every move: left in the middle it shows as "Paused" in My games
// and opens again exactly as it was (Continue), or is resigned or deleted there. Here: what is saved (PausedGame), the
// Play page's state turned into it and back, and a finished game turned into the record saved in My games.
// Saved in local-data/paused_games (store/useApp.ts), so a backup keeps it and "Delete everything" removes it.
import { Chess } from 'chess.js';
import type { CheckKind, Color, GameRecord, Result, Termination } from '../../contracts/types';
import type { MoveFacts } from '../../coach/protocol';
import { makeAppPgn } from '../../core';
import type { LookMark } from '../../simple/looks';
import { firstPlyOf, other, speedOf, turnOf } from './helpers';
import { netOfOld, type OldCoach } from './oldCoached';
import type { NetMemory, StopRecord } from './safetyNet';
import type { ClockReading, PlyLog } from './takeBack';

/** The file store's collection of paused games. */
export const PAUSED_COLLECTION = 'paused_games';

/** The two kinds of game. safety: with the coach (its name from when it was the "Safety net": saved games and links carry it). */
export type PlayMode = 'normal' | 'safety';
export const KIND_NAME: Record<PlayMode, string> = { normal: 'Normal game', safety: 'With the coach' };
/**
 * A kind as it stands in a saved game, his last choice or a link; null when it says nothing. There is one coach: the older
 * names (the AI coach's until 23 Dec 2026, and "Checklist practice") all mean a game with him.
 */
export const playModeOf = (name: unknown): PlayMode | null =>
  (name === 'normal' ? 'normal' : ['safety', 'coached', 'practice', 'checklist'].includes(name as string) ? 'safety' : null);

/** The game's settings, fixed when it starts. `base` and `inc` in seconds, both 0 without a clock. */
export interface GameSetup { base: number; inc: number; playerColor: Color; level: number; startFen: string; withCoach: boolean }

/** A move as the Play page keeps it: `clock` is the mover's seconds left after it (one decimal). */
export interface PlayedMove { ply: number; san: string; uci: string; fen: string; clock: number }

export interface Ending { result: Result; termination: Termination; text: string; pgnResult: '1-0' | '0-1' | '1/2-1/2'; endedAt: number }

/** The clocks of a game: ms left on each; the running one counts down from `since` (performance.now()). */
export interface Clocks { white: number; black: number; running: Color | null; since: number }

// ----- what a game has open (kept as it was) -----

/** A move the coach stopped him at, with the question that would have caught it. */
export interface NetCard { question: CheckKind | null; facts: MoveFacts }
/** A game with the coach: what he remembers, the stops so far, the open one, and the answer he drew after a second try. */
export interface NetState { mem: NetMemory; stops: StopRecord[]; stop: NetCard | null; answer: NetCard | null }
/** The colours' "Before the bot answers" card: the bot (and its clock) waits while it is open. */
export interface LooksStop { fen: string; marks: LookMark[] }

/** One move of a paused game: what is needed to play it again, and the mover's clock after it (seconds). */
export interface PausedMove { san: string; uci: string; clock: number }

export interface PausedGame {
  id: string;                       // "play-<ms the game started>"
  startedAt: number;                // ms epoch
  updatedAt: number;                // ms epoch: when it was last played
  mode: PlayMode | 'coached';
  base: number;                     // seconds; 0 without a clock
  inc: number;
  playerColor: Color;
  level: number;                    // the bot's level
  startFen: string;
  moves: PausedMove[];
  /** Both clocks (ms) when it was saved: the clock that was running already has the time used taken off. */
  clocks: ClockReading;
  /** Both clocks (ms) just before each move, one per move: what a take-back puts back. */
  plyClocks: ClockReading[];
  takebacks: number;                // take-backs in a normal game
  looksUsed: boolean;               // the colours were on at some moment
  practiceId: string;               // the coach's talk and stops belong to it
  net?: NetState;
  /** Only in a game from before 23 Dec 2026 with the old AI coach (`mode` 'coached'). */
  coach?: OldCoach;
  looksStop?: LooksStop | null;
  /** The player's last move was still being checked (by the coach or the colours) when the game was left. */
  checkPending?: boolean;
  /** With `checkPending`: how long the player thought about that move, in ms (for the coach's records). */
  thinkMs?: number;
  /** The save's number: it only grows, so the app's server keeps the newer of two saves that arrive out of order. */
  rev?: number;
}

/** The Play page's game as it stands: what `pausedGameOf` saves. `clocks`: both clocks as they show now (`clocksAt`). */
export interface LiveGame {
  id: string;
  startedAt: number;
  setup: GameSetup;
  moves: PlayedMove[];
  plyLog: PlyLog[];
  clocks: ClockReading;
  takebacks: number;
  looksUsed: boolean;
  practiceId: string;
  net?: NetState;
  looksStop?: LooksStop | null;
  checkPending?: boolean;
  thinkMs?: number;
}

/** What `restoreGame` gives back: the Play page starts from it. */
export interface RestoredGame {
  setup: GameSetup;
  fen: string;
  moves: PlayedMove[];
  plyLog: PlyLog[];
  clocks: ClockReading;
  /** The clock to start when the game goes on: the side to move's, or none while the bot waits for the colours' card. */
  running: Color | null;
  takebacks: number;
  looksUsed: boolean;
  practiceId: string;
  net: NetState | null;
  looksStop: LooksStop | null;
  checkPending: boolean;
  /** The thinking time of the move to check again (0 when not known). */
  thinkMs: number;
}

/** What both clocks show at `t` (performance.now()): the running one has the time since `since` taken off. */
export function clocksAt(k: Clocks, t: number): ClockReading {
  const left = (c: Color) => Math.max(0, Math.round(k.running === c ? k[c] - (t - k.since) : k[c]));
  return { white: left('white'), black: left('black') };
}

/** The game as it stands, to be saved. */
export function pausedGameOf(g: LiveGame, updatedAt: number): PausedGame {
  const s = g.setup;
  return {
    id: g.id,
    startedAt: g.startedAt,
    updatedAt,
    mode: s.withCoach ? 'safety' : 'normal',
    base: s.base,
    inc: s.inc,
    playerColor: s.playerColor,
    level: s.level,
    startFen: s.startFen,
    moves: g.moves.map((m) => ({ san: m.san, uci: m.uci, clock: m.clock })),
    clocks: { white: Math.round(g.clocks.white), black: Math.round(g.clocks.black) },
    plyClocks: g.plyLog.map((p) => ({ white: Math.round(p.clocksBefore.white), black: Math.round(p.clocksBefore.black) })),
    takebacks: g.takebacks,
    looksUsed: g.looksUsed,
    practiceId: g.practiceId,
    ...(g.net ? { net: g.net } : {}),
    ...(g.looksStop ? { looksStop: g.looksStop } : {}),
    ...(g.checkPending ? { checkPending: true, thinkMs: Math.max(0, Math.round(g.thinkMs ?? 0)) } : {}),
  };
}

/** The game's settings, from the saved game. */
export function setupOf(p: PausedGame): GameSetup {
  return {
    base: p.base, inc: p.inc, playerColor: p.playerColor, level: p.level, startFen: p.startFen,
    withCoach: playModeOf(p.mode) === 'safety',
  };
}

/** The saved game, ready to play on: its moves are played again from the start. Null when one of them no longer plays. */
export function restoreGame(p: PausedGame): RestoredGame | null {
  let c: Chess;
  try {
    c = new Chess(p.startFen);
  } catch {
    return null;
  }
  const first = firstPlyOf(p.startFen);
  const moves: PlayedMove[] = [];
  const plyLog: PlyLog[] = [];
  for (let i = 0; i < p.moves.length; i++) {
    const m = p.moves[i];
    const fenBefore = c.fen();
    const by: Color = c.turn() === 'w' ? 'white' : 'black';
    try {
      const mv = c.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
      if (mv.san !== m.san) return null;
    } catch {
      return null;
    }
    plyLog.push({ by, fenBefore, clocksBefore: { ...(p.plyClocks[i] ?? p.clocks) } });
    moves.push({ ply: first + i, san: m.san, uci: m.uci, fen: c.fen(), clock: m.clock });
  }
  const looksStop = p.looksStop ?? null;
  return {
    setup: setupOf(p),
    fen: c.fen(),
    moves,
    plyLog,
    clocks: { ...p.clocks },
    running: looksStop ? null : turnOf(c.fen()),
    takebacks: p.takebacks,
    looksUsed: p.looksUsed,
    practiceId: p.practiceId,
    net: p.net ?? (p.coach ? netOfOld(p.coach) : null),
    looksStop,
    checkPending: !!p.checkPending,
    thinkMs: p.thinkMs ?? 0,
  };
}

// ----- a finished game -----

export const botNameOf = (level: number) => `Bot level ${level}`;

/** The sentence of a game the player resigned (the Play page's Resign, and Resign in My games). */
export const RESIGNED_TEXT = 'You resigned. The bot wins.';

/**
 * The record saved in My games when a game ends. The coach, a take-back and the colours at any moment make it a game
 * with help (`coached`), which Progress leaves out (eval/matrix.ts countsForEvaluation).
 */
export function gameRecordOf(
  g: { setup: GameSetup; moves: { san: string; clock?: number }[]; takebacks: number; looksUsed: boolean },
  e: Ending,
  playerName: string,
): GameRecord {
  const { base, inc, playerColor, level, startFen, withCoach } = g.setup;
  const botName = botNameOf(level);
  const timeControl = withCoach ? '-' : inc ? `${base}+${inc}` : String(base);
  const pgn = makeAppPgn({
    white: playerColor === 'white' ? playerName : botName,
    black: playerColor === 'black' ? playerName : botName,
    result: e.pgnResult,
    timeControl,
    date: new Date(e.endedAt),
    moves: g.moves.map((m) => ({ san: m.san, clock: withCoach ? undefined : m.clock })),
    termination: e.text,
    startFen,
  });
  return {
    id: `app-${e.endedAt}`,
    source: 'app',
    pgn,
    playedAt: e.endedAt,
    timeControl,
    baseSeconds: base,
    incrementSeconds: inc,
    speed: withCoach ? 'rapid' : speedOf(base, inc),
    rated: false,
    playerColor,
    playerName,
    opponentName: botName,
    result: e.result,
    termination: e.termination,
    plyCount: g.moves.length,
    botLevel: level,
    appMode: withCoach ? 'coach' : 'bot',
    ...(withCoach || g.takebacks > 0 || g.looksUsed ? { coached: true } : {}),
  };
}

/**
 * The clock that runs once an opened game shows. A game left while the colours' card ("Before the bot answers") was
 * open was saved with no clock running; when the colours are off now, no card waits and the bot answers at once, so
 * the clock of the side to move runs (the bot's first think was free once).
 */
export function runningOnOpen(r: RestoredGame, looksOn: boolean): Color | null {
  return r.looksStop && !looksOn ? turnOf(r.fen) : r.running;
}

/** Resign in My games: the paused game ends as a loss by resignation at `endedAt`. */
export function resignedRecord(p: PausedGame, endedAt: number, playerName: string): GameRecord {
  const bot = other(p.playerColor);
  const rec = gameRecordOf(
    { setup: setupOf(p), moves: p.moves, takebacks: p.takebacks, looksUsed: p.looksUsed },
    { result: 'loss', termination: 'resignation', pgnResult: bot === 'white' ? '1-0' : '0-1', text: RESIGNED_TEXT, endedAt },
    playerName,
  );
  // one id per paused game: when its paused copy could not be removed and he resigns it again, no second loss is
  // saved (the games list skips an id it has).
  return { ...rec, id: `app-resigned-${p.id}` };
}

// ----- the row in My games -----

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** When a game was last played, in plain words: "just now", "5 minutes ago", "3 hours ago", "yesterday", "on 3 Dec". */
export function lastPlayed(t: number, now: number): string {
  const ago = Math.max(0, now - t);
  const min = Math.floor(ago / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  if (h < 48) return 'yesterday';
  const d = new Date(t);
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `on ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** A paused game's row: who it is against, the kind of game (null for a normal one), the side, the moves, when. */
export function pausedRow(p: PausedGame, now: number): { against: string; kind: string | null; side: string; moves: string; when: string } {
  const full = Math.ceil(p.moves.length / 2);
  return {
    against: botNameOf(p.level),
    kind: playModeOf(p.mode) === 'safety' ? KIND_NAME.safety : null,
    side: `You play ${p.playerColor === 'white' ? 'White' : 'Black'}`,
    moves: `${full} move${full === 1 ? '' : 's'}`,
    when: lastPlayed(p.updatedAt, now),
  };
}
