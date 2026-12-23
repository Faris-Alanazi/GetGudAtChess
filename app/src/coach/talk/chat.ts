// The plain parts of a talk with the coach: which lines the server has not heard yet, which drawings belong to the board, where a
// talk is kept between two visits. No screen and no network here.
import { Chess } from 'chess.js';
import type { SessionInfo } from '../api';
import type { CoachAction, SentenceDraw } from '../protocol';

export type ShownPosition = Extract<CoachAction, { type: 'position' }>;
export type CoachQuestion = Extract<CoachAction, { type: 'question' }>;

export interface ChatLine {
  id: string;
  who: 'coach' | 'you' | 'app';
  text: string;
  /** The place on the board it was said about, and what it draws there. */
  ply?: number;
  fen?: string;
  draw?: SentenceDraw;
  /** A position shown under the words. */
  position?: ShownPosition;
  /** Said by the app itself, without the coach's AI: the server has not heard it. */
  own?: boolean;
}

/** At most this much of what was said on the page goes along with his next question. */
export const SAID_LINES = 24;
const SAID_LETTERS = 400;

/** What was said on the page since the server last heard something, oldest first. */
export function unheard(lines: readonly ChatLine[]): { who: 'coach' | 'you'; text: string }[] {
  let from = lines.length;
  while (from > 0 && lines[from - 1].own) from--;
  return lines.slice(from).flatMap((l) => (l.who === 'app' ? [] : [{ who: l.who, text: l.text.slice(0, SAID_LETTERS) }])).slice(-SAID_LINES);
}

/** A saved talk as lines of the page. */
export const linesOf = (s: Pick<SessionInfo, 'transcript'>): ChatLine[] =>
  s.transcript.map((t) => ({ id: t.id, who: t.role === 'owner' ? 'you' : t.role, text: t.text, ply: t.ply, fen: t.fen, draw: t.draw, position: t.position }));

/** Was the last word of it said today? A talk about his chess starts afresh every day. */
export function fromToday(s: Pick<SessionInfo, 'transcript'>, now = new Date()): boolean {
  const last = s.transcript.at(-1);
  return !!last && new Date(last.at).toDateString() === now.toDateString();
}

/** A talk nobody goes on with, that has something of his in it and was never closed. */
export const isOver = (s: Pick<SessionInfo, 'transcript' | 'ended'>, now = new Date()): boolean =>
  !s.ended && !fromToday(s, now) && s.transcript.some((t) => t.role === 'owner');

export type Drawing = Omit<Extract<CoachAction, { type: 'draw' }>, 'type'>;

/** All drawings that belong to one position, as one (the first colour named wins). */
export function drawingFor(fen: string, list: readonly Drawing[]): Drawing | null {
  const here = list.filter((d) => d.fens.includes(fen));
  if (!here.length) return null;
  const arrows = new Map<string, Drawing['arrows'][number]>();
  const squares = new Map<string, Drawing['squares'][number]>();
  for (const d of here) {
    for (const a of d.arrows) if (!arrows.has(a.from + a.to)) arrows.set(a.from + a.to, a);
    for (const q of d.squares) if (!squares.has(q.square)) squares.set(q.square, q);
  }
  return { arrows: [...arrows.values()], squares: [...squares.values()], fens: [fen] };
}

export function sanIn(fen: string, uci: string): string | null {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
}

export function newTalkId(): string {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return 's' + Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('');
}

// ----- where a talk is kept: the server has its words, the browser only its name -----
const nameOf = (keep: string) => `coach-session:${keep}`;
export function keptTalk(keep: string): string | null {
  try { return localStorage.getItem(nameOf(keep)); } catch { return null; }
}
export function keepTalk(keep: string, id: string | null): void {
  try {
    if (id) localStorage.setItem(nameOf(keep), id);
    else localStorage.removeItem(nameOf(keep));
  } catch { /* a browser that keeps nothing: the talk is still on the server */ }
}
