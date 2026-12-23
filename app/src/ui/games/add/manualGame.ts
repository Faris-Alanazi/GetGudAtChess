// Add a game by hand: the details (your side and the result are required; the opponent, the date, where it was played
// and the speed are not) and the record saved in My games (source 'manual', labelled "Added by hand"). Such a game is
// reviewed by the engine like any other, and counts in Progress by the usual rules (eval/matrix.ts).
import type { Color, GameRecord, Result, Speed, Termination } from '../../../contracts/types';
import { makeAppPgn, parseTimeControl } from '../../../core';
import { speedOf } from '../../play/helpers';
import type { PgnResult } from './readPasted';

export type Venue = NonNullable<GameRecord['venue']>;

export const VENUES: { value: Venue; label: string }[] = [
  { value: 'board', label: 'Over the board' },
  { value: 'online', label: 'Online on another site' },
  { value: 'other', label: 'Other' },
];

export const SPEED_CHOICES: { value: Speed; label: string }[] = [
  { value: 'bullet', label: 'Bullet' },
  { value: 'blitz', label: 'Blitz' },
  { value: 'rapid', label: 'Rapid' },
  { value: 'daily', label: 'Daily' },
];

export const RESULT_CHOICES: { value: Result; label: string }[] = [
  { value: 'win', label: 'I won' },
  { value: 'loss', label: 'I lost' },
  { value: 'draw', label: 'Draw' },
];

export interface ManualDetails {
  side: Color;
  result: Result;
  opponent: string;                 // may be empty: "Opponent"
  date: string;                     // "YYYY-MM-DD", today by default
  venue?: Venue;
  speed: Speed;                     // Rapid by default
}

/** The moves of the game and what the game itself says (a pasted game; a game played on the board has only moves). */
export interface ManualGame {
  startFen: string;
  moves: { san: string; clock?: number }[];
  timeControl?: string;
  ended?: Termination;
}

export const DETAILS_MISSING = {
  both: 'Choose your side and the result.',
  side: 'Choose your side.',
  result: 'Choose the result.',
} as const;

/** What is still to choose before the game can be saved, in words; null when nothing is. */
export function missingDetails(d: { side: Color | null; result: Result | null }): string | null {
  if (!d.side && !d.result) return DETAILS_MISSING.both;
  if (!d.side) return DETAILS_MISSING.side;
  if (!d.result) return DETAILS_MISSING.result;
  return null;
}

/** The written result ("1-0") as won, lost or draw for the player's side. */
export function resultFor(r: PgnResult | undefined, side: Color): Result | undefined {
  if (!r) return undefined;
  if (r === '1/2-1/2') return 'draw';
  return (r === '1-0') === (side === 'white') ? 'win' : 'loss';
}

/** The local date of a moment, as "YYYY-MM-DD" (the date box's own format). */
export function dateOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The moment saved as the end of the game: now for a game of today, noon of its own day for an older one. */
export function playedAtFor(date: string, now: number): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || date === dateOf(now)) return now;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime();
  return Number.isFinite(t) ? t : now;
}

/** The speed a time control means ("600+5": rapid), by the app's usual bands; undefined when there is none. */
export function speedOfTimeControl(tc: string | undefined): Speed | undefined {
  const t = (tc ?? '').trim();
  if (!t || t === '-' || t === '?') return undefined;
  if (t.includes('/')) return 'daily';
  const { baseSeconds, incrementSeconds } = parseTimeControl(t);
  return baseSeconds > 0 ? speedOf(baseSeconds, incrementSeconds) : undefined;
}

const pgnResultOf = (r: Result, side: Color): PgnResult => (r === 'draw' ? '1/2-1/2' : (r === 'win') === (side === 'white') ? '1-0' : '0-1');

/** The record of a game added by hand. */
export function manualRecord(game: ManualGame, d: ManualDetails, o: { now: number; playerName: string }): GameRecord {
  const playedAt = playedAtFor(d.date, o.now);
  const opponent = d.opponent.trim() || 'Opponent';
  const tc = speedOfTimeControl(game.timeControl) && game.timeControl ? game.timeControl.trim() : '-';
  const { baseSeconds, incrementSeconds } = tc === '-' ? { baseSeconds: 0, incrementSeconds: 0 } : parseTimeControl(tc);
  const venue = VENUES.find((v) => v.value === d.venue);
  const pgn = makeAppPgn({
    white: d.side === 'white' ? o.playerName : opponent,
    black: d.side === 'black' ? o.playerName : opponent,
    result: pgnResultOf(d.result, d.side),
    timeControl: tc,
    date: new Date(playedAt),
    moves: game.moves.map((m) => ({ san: m.san, clock: m.clock })),
    startFen: game.startFen,
    event: 'Added by hand',
    site: venue ? venue.label : '?',
  });
  return {
    id: `hand-${o.now}`,
    source: 'manual',
    pgn,
    playedAt,
    timeControl: tc,
    baseSeconds,
    incrementSeconds,
    speed: d.speed,
    rated: false,
    playerColor: d.side,
    playerName: o.playerName,
    opponentName: opponent,
    result: d.result,
    termination: game.ended ?? 'other',
    plyCount: game.moves.length,
    ...(venue ? { venue: venue.value } : {}),
  };
}

// ----- the details form -----

/** The form as it stands: nothing chosen yet is null. The date is today and the speed Rapid until changed. */
export interface DetailsDraft { side: Color | null; result: Result | null; opponent: string; date: string; venue: Venue | null; speed: Speed }
export type DraftField = keyof DetailsDraft;

/** What the game itself says: a pasted game's names, result, date and time control; a game played on the board: how it ended. */
export interface GameFacts { white?: string; black?: string; result?: PgnResult; date?: string; timeControl?: string }

const realName = (n: string | undefined) => (n && n.trim() && n.trim() !== '?' ? n.trim() : undefined);

/**
 * The form filled in from the game where the player has not chosen or typed (`typed`): their side when the game names
 * them (their chess.com name, `username`), the result for that side, the opponent's name, the date and the speed.
 */
export function draftFor(d: DetailsDraft, typed: DraftField[], f: GameFacts, username: string): DetailsDraft {
  const mine = (f2: DraftField) => typed.includes(f2);
  const me = username.trim().toLowerCase();
  const white = realName(f.white);
  const black = realName(f.black);
  let side = d.side;
  if (!mine('side') && me) {
    const w = white?.toLowerCase() === me;
    const b = black?.toLowerCase() === me;
    if (w !== b) side = w ? 'white' : 'black';
  }
  const result = !mine('result') && side && f.result ? resultFor(f.result, side) ?? d.result : d.result;
  const other = side === 'white' ? black : side === 'black' ? white : undefined;
  const opponent = !mine('opponent') && other ? other : d.opponent;
  const date = !mine('date') && f.date ? f.date : d.date;
  const speed = (!mine('speed') && speedOfTimeControl(f.timeControl)) || d.speed;
  return { ...d, side, result, opponent, date, speed };
}

/** The details ready to save, or what is still to choose, in words. */
export function detailsOf(d: DetailsDraft): ManualDetails | string {
  const missing = missingDetails(d);
  if (missing || !d.side || !d.result) return missing ?? DETAILS_MISSING.both;
  return { side: d.side, result: d.result, opponent: d.opponent, date: d.date, speed: d.speed, ...(d.venue ? { venue: d.venue } : {}) };
}
