// What he chooses before a game against the bot (the kind of game, the time, the colour, the bot's level): his last choice
// is kept in the browser, a link can set it, and it becomes the game that is played. Pure, apart from that memory.
import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { Color } from '../../contracts/types';
import { BOT_LEVELS } from '../../core';
import { positionProblem } from './helpers';
import { playModeOf, type GameSetup, type PlayMode } from './paused';

export type TimeId = '5+3' | '3+2' | '10+0' | '15+10' | 'custom';
export const TIMES: { id: TimeId; label: string; base: number; inc: number }[] = [
  { id: '5+3', label: '5 + 3', base: 300, inc: 3 },
  { id: '3+2', label: '3 + 2', base: 180, inc: 2 },
  { id: '10+0', label: '10 + 0', base: 600, inc: 0 },
  { id: '15+10', label: '15 + 10', base: 900, inc: 10 },
  { id: 'custom', label: 'Custom', base: 300, inc: 3 },
];

export interface SetupChoice {
  mode: PlayMode;
  time: TimeId;
  /** His own time: minutes for each side, and seconds more after every move. */
  customMin: number;
  customInc: number;
  color: Color | 'random';
  level: number;
}
/** The first time. The level is then the one that is an even match for him, when his own games say which (eval/botMatch.ts). */
export const DEFAULT_SETUP: SetupChoice = { mode: 'normal', time: '5+3', customMin: 5, customInc: 3, color: 'white', level: 1 };

const isLevel = (n: unknown): n is number => BOT_LEVELS.some((b) => b.level === n);
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

// ----- his last choice -----

const SETUP_KEY = 'cc-play-setup';

/** The choice as it was kept; a part that is missing or means nothing any more is as the first time. `even`: his even match. */
export function readSetup(raw: string | null, even: number | null = null): SetupChoice {
  let s: Partial<Record<keyof SetupChoice, unknown>> = {};
  try { s = (JSON.parse(raw ?? '{}') ?? {}) as typeof s; } catch { /* the first time */ }
  const d = { ...DEFAULT_SETUP, level: even ?? DEFAULT_SETUP.level };
  return {
    mode: playModeOf(s.mode) ?? d.mode,
    time: TIMES.find((t) => t.id === s.time)?.id ?? d.time,
    ...customTime(isNumber(s.customMin) ? s.customMin : d.customMin, isNumber(s.customInc) ? s.customInc : d.customInc),
    color: s.color === 'white' || s.color === 'black' || s.color === 'random' ? s.color : d.color,
    level: isLevel(s.level) ? s.level : d.level,
  };
}
export function loadSetup(even: number | null = null): SetupChoice {
  try { return readSetup(localStorage.getItem(SETUP_KEY), even); } catch { return readSetup(null, even); }
}
export function storeSetup(s: SetupChoice): void {
  try { localStorage.setItem(SETUP_KEY, JSON.stringify(s)); } catch { /* it is asked again next time */ }
}

/** Reads a link: /play?type=normal|safety&tc=300+3&level=N&fen=... (what it does not say stays as he had it). */
export function setupFromLink(params: URLSearchParams, last: SetupChoice): SetupChoice {
  const next: SetupChoice = { ...last, mode: playModeOf(params.get('type')) ?? last.mode };
  const level = Number(params.get('level'));
  if (isLevel(level)) next.level = level;
  const tc = /^(\d+)\+(\d+)$/.exec((params.get('tc') ?? '').replace(' ', '+'));
  if (tc) {
    const [base, inc] = [Number(tc[1]), Number(tc[2])];
    const known = TIMES.find((t) => t.id !== 'custom' && t.base === base && t.inc === inc);
    if (known) next.time = known.id;
    else Object.assign(next, { time: 'custom' as TimeId }, customTime(Math.round(base / 60), inc));
  }
  return next;
}

// ----- the time -----

const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n) || 0));
/** His own time inside its limits: what the two boxes become when he leaves them. */
export const customTime = (min: number, inc: number): Pick<SetupChoice, 'customMin' | 'customInc'> => ({ customMin: within(min, 1, 180), customInc: within(inc, 0, 60) });

/** The clock of a normal game, in seconds. */
export function timeOf(s: SetupChoice): { base: number; inc: number } {
  const t = TIMES.find((x) => x.id === s.time) ?? TIMES[0];
  if (t.id !== 'custom') return { base: t.base, inc: t.inc };
  const own = customTime(s.customMin, s.customInc);
  return { base: own.customMin * 60, inc: own.customInc };
}

/** "5 minutes each, and 3 more seconds after every move." */
export function timeWords({ base, inc }: { base: number; inc: number }): string {
  const min = base / 60;
  return `${min} minute${min === 1 ? '' : 's'} each${inc ? `, and ${inc} more second${inc === 1 ? '' : 's'} after every move` : ''}.`;
}

// ----- the game it becomes -----

export function resolveSetup(s: SetupChoice, startFen: string, chance: () => number = Math.random): GameSetup {
  const withCoach = s.mode === 'safety';
  // a game with the coach has no clock
  const { base, inc } = withCoach ? { base: 0, inc: 0 } : timeOf(s);
  const playerColor: Color = s.color === 'random' ? (chance() < 0.5 ? 'white' : 'black') : s.color;
  return { base, inc, playerColor, level: s.level, startFen, withCoach };
}

/** Where the game starts: the position of the link, or the normal start with a note that says why. */
export function startFrom(fen: string | null): { fen: string; custom: boolean; note: string | null } {
  const normal = (note: string | null) => ({ fen: DEFAULT_POSITION, custom: false, note: note && `${note} The game starts from the normal start.` });
  if (!fen) return normal(null);
  const problem = positionProblem(fen);
  if (problem) return normal(`This position cannot be used. ${problem}`);
  if (new Chess(fen).moves().length === 0) return normal('In this position the game is already over.');
  return { fen, custom: true, note: null };
}
