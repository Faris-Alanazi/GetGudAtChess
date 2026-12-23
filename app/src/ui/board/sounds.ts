// Board sounds: which set is chosen, how loud, and playing them. The sounds themselves are worked out as numbers when
// they are first needed (sound/voices.ts, sound/synth.ts): no sound files. Every square and every piece sounds a little
// different, as on a real board, and a move on the left of the board is heard a little to the left.
import { renderSound, type OwnSet, type PieceKind, type SoundKind } from './sound/voices';

export type { OwnSet, PieceKind, SoundKind } from './sound/voices';
export type SoundSet = OwnSet | 'off';

export const SOUND_SETS: { id: SoundSet; name: string; about: string }[] = [
  { id: 'walnut', name: 'Walnut', about: 'A heavy wooden piece on a walnut board. Warm and short.' },
  { id: 'marble', name: 'Marble', about: 'Stone on stone. Clear and bright.' },
  { id: 'velvet', name: 'Velvet', about: 'Felt under the piece. Low and quiet, good for late at night.' },
  { id: 'studio', name: 'Studio', about: 'Every file of the board has its own soft note, so a game becomes a small tune.' },
  { id: 'off', name: 'Off', about: 'No sound.' },
];

export const SOUND_KINDS: { id: SoundKind; name: string }[] = [
  { id: 'move', name: 'Move' },
  { id: 'capture', name: 'Take' },
  { id: 'check', name: 'Check' },
  { id: 'castle', name: 'Castle' },
  { id: 'promote', name: 'Promote' },
  { id: 'win', name: 'You win' },
  { id: 'loss', name: 'You lose' },
  { id: 'draw', name: 'Draw' },
  { id: 'solved', name: 'Solved' },
  { id: 'missed', name: 'Missed' },
  { id: 'low', name: 'Low time' },
  { id: 'error', name: 'Not allowed' },
];

/** The sounds a move on the board makes; the others are signs of the page (solved, a win, a low clock). */
const ON_BOARD: SoundKind[] = ['move', 'capture', 'check', 'castle', 'promote'];

export interface PlayOptions {
  /** Another set than the chosen one (Settings: trying one). */
  set?: SoundSet;
  /** The square the piece lands on, and the piece. */
  square?: string;
  piece?: PieceKind;
  /** -1 left to 1 right, as he sees the board. */
  side?: number;
  /** Seconds from now. */
  after?: number;
}

export const DEFAULT_VOLUME = 80;
/** 80 is the level the sounds were made for, 0 is silence. Above 80 there are only 2 decibels left before the loudest
 *  tap would crackle, so the last part of the slider climbs gently. */
export const gainFor = (volume: number): number => {
  const x = Math.max(0, Math.min(100, volume)) / DEFAULT_VOLUME;
  return x <= 1 ? x * x : x;
};

const isOwn = (s: string): s is OwnSet => s === 'walnut' || s === 'marble' || s === 'velvet' || s === 'studio';

let current: SoundSet = 'walnut';
let volume = DEFAULT_VOLUME;
let ctx: AudioContext | null = null;
let lastBoardSound = -1000;
const made = new Map<string, AudioBuffer>();

/** The chosen set. A name from an older version means the first set. */
export function setSoundSet(s: string): void {
  current = s === 'off' ? 'off' : isOwn(s) ? s : 'walnut';
}
export function setSoundVolume(v: number | undefined): void {
  volume = v ?? DEFAULT_VOLUME;
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const rate = ctx.sampleRate;
      const set = current;
      // the first sound of a kind takes a few thousandths of a second more to make: do the usual ones in a quiet moment
      const early = () => { if (isOwn(set)) for (const k of ['move', 'capture', 'check'] as const) renderSound(set, k, rate); };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(early);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function bufferOf(ac: AudioContext, set: OwnSet, kind: SoundKind, square?: string, piece?: PieceKind): AudioBuffer {
  const key = `${set}:${kind}:${square ?? ''}:${piece ?? ''}`;
  const hit = made.get(key);
  if (hit) return hit;
  const [left, right] = renderSound(set, kind, ac.sampleRate, { square, piece });
  const buffer = ac.createBuffer(2, left.length, ac.sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  if (made.size > 300) made.clear(); // about 25 MB at most
  made.set(key, buffer);
  return buffer;
}

/** Plays a sound in the chosen set. Never throws: a sound is not worth breaking a move for. */
export function playSound(kind: SoundKind, o: PlayOptions = {}): void {
  const set = o.set ?? current;
  if (set === 'off' || volume <= 0) return;
  const now = performance.now();
  const board = ON_BOARD.includes(kind);
  // stepping fast through a game: not every move, or they run together
  if (board && !o.after && now - lastBoardSound < 40) return;
  // a sign right after a move waits until the piece has landed ("solved" comes with the last move)
  const wait = o.after ?? (!board && now - lastBoardSound < 150 ? 0.14 : 0);
  if (board) lastBoardSound = now;
  const ac = audio();
  if (!ac) return;
  try {
    const src = ac.createBufferSource();
    src.buffer = bufferOf(ac, set, kind, o.square, o.piece);
    const gain = ac.createGain();
    gain.gain.value = gainFor(volume);
    src.connect(gain);
    if (o.side && typeof ac.createStereoPanner === 'function') {
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, o.side)) * 0.4;
      gain.connect(pan).connect(ac.destination);
    } else gain.connect(ac.destination);
    src.start(ac.currentTime + wait);
  } catch {
    // no sound this time
  }
}

/** A short game to hear a set by: quiet moves, a take, a check, castling, and a mate. */
const SHORT_GAME: { at: number; kind: SoundKind; square: string; piece: PieceKind }[] = [
  { at: 0, kind: 'move', square: 'e4', piece: 'p' },
  { at: 0.55, kind: 'move', square: 'e5', piece: 'p' },
  { at: 1.1, kind: 'move', square: 'f3', piece: 'n' },
  { at: 1.6, kind: 'move', square: 'c6', piece: 'n' },
  { at: 2.15, kind: 'move', square: 'c4', piece: 'b' },
  { at: 2.75, kind: 'castle', square: 'g1', piece: 'k' },
  { at: 3.45, kind: 'capture', square: 'd4', piece: 'p' },
  { at: 4.05, kind: 'capture', square: 'd4', piece: 'n' },
  { at: 4.75, kind: 'check', square: 'f7', piece: 'b' },
  { at: 5.6, kind: 'move', square: 'e7', piece: 'k' },
  { at: 6.2, kind: 'check', square: 'f7', piece: 'q' },
  { at: 6.75, kind: 'win', square: 'f7', piece: 'q' },
];
export const SHORT_GAME_SECONDS = 8.5;
export function playShortGame(set: SoundSet): void {
  for (const m of SHORT_GAME) playSound(m.kind, { set, square: m.square, piece: m.piece, side: (m.square.charCodeAt(0) - 100.5) / 3.5, after: 0.02 + m.at });
}
