// The app's own sound sets: what each is made of (synth.ts does the maths), and what happens in every sound.
//   Walnut  a heavy piece with a thin felt on a walnut board; chimes on wooden bars
//   Marble  stone on stone; chimes on small bells
//   Velvet  felt on felt: low and quiet; chimes like a soft piano
//   Studio  every file of the board has its own note, all from one scale that always sounds right together
import { cutLow, loudness, peakOf, plate, push, room, scratch, strike, type Stereo, type Tone } from './synth';

export type OwnSet = 'walnut' | 'marble' | 'velvet' | 'studio';
export type SoundKind =
  | 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'win' | 'loss' | 'draw' | 'end' | 'error'
  // training: the puzzle is solved, the answer was wrong, the clock is running low
  | 'solved' | 'missed' | 'low';
export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
/** Where the sound happens: the square the piece lands on (e4) and the piece. Without them: a knight in the middle. */
export interface Place { square?: string; piece?: PieceKind }

interface Voice {
  board: { base: number; grain: number; loss: number; hold: number };
  /** The piece's own tones, how fast they die, and how loud they are beside the board. */
  piece: { tones: number[]; loss: number; hold: number; level: number };
  /** Something under the board that answers low (the table). */
  under?: { tones: Tone[]; contact: number };
  /** Seconds of contact, and the share of a second, harder contact at the edge of the base. */
  contact: number;
  edge: number;
  scratch: { fall: number; low: number; high: number; gain: number };
  /** The small second tap when the piece settles; how loud piece touches piece when one is taken. */
  settle: number;
  clack: number;
  room: { mix: number; seconds: number; tone: number };
  /** The bars, bells or strings of its chimes: each partial as [times the note, loudness, share of the ring]. */
  chime: { partials: [number, number, number][]; ring: number; contact: number; octave: number };
  /** Louder or quieter than the others, in decibels. */
  level: number;
}

const VOICES: Record<OwnSet, Voice> = {
  walnut: {
    board: { base: 172, grain: 1.9, loss: 0.03, hold: 20 },
    piece: { tones: [960, 1710, 2740, 4050], loss: 0.022, hold: 95, level: 0.55 },
    contact: 0.00085, edge: 0.2,
    scratch: { fall: 0.0011, low: 900, high: 5200, gain: 0.5 },
    settle: 0.12, clack: 0.5,
    room: { mix: 0.11, seconds: 0.2, tone: 3200 },
    chime: { partials: [[1, 1, 1], [3.93, 0.3, 0.24], [9.6, 0.08, 0.09]], ring: 0.21, contact: 0.0008, octave: 1 },
    level: 0,
  },
  marble: {
    board: { base: 610, grain: 1.12, loss: 0.0045, hold: 92 },
    piece: { tones: [2280, 3640, 5250, 7100], loss: 0.004, hold: 135, level: 0.5 },
    under: { tones: [{ f: 236, tau: 0.015, a: 0.42 }, { f: 388, tau: 0.011, a: 0.4 }], contact: 0.001 },
    contact: 0.00021, edge: 0,
    scratch: { fall: 0.0006, low: 2200, high: 7000, gain: 0.3 },
    settle: 0.14, clack: 0.55,
    room: { mix: 0.12, seconds: 0.26, tone: 4500 },
    chime: { partials: [[1, 1, 1], [2.756, 0.2, 0.45], [5.404, 0.07, 0.2]], ring: 0.3, contact: 0.0005, octave: 2 },
    level: -1.5,
  },
  velvet: {
    board: { base: 218, grain: 1.4, loss: 0.06, hold: 26 },
    piece: { tones: [470, 760], loss: 0.04, hold: 60, level: 0.95 },
    contact: 0.0017, edge: 0.03,
    scratch: { fall: 0.011, low: 180, high: 1100, gain: 0.35 },
    settle: 0.05, clack: 0.2,
    room: { mix: 0.05, seconds: 0.14, tone: 1500 },
    chime: {
      partials: [[1, 1, 1], [2.0012, 0.36, 0.7], [3.003, 0.16, 0.52], [4.006, 0.08, 0.42], [5.01, 0.04, 0.34], [6.02, 0.02, 0.3]],
      ring: 0.3, contact: 0.0026, octave: 1,
    },
    level: -4,
  },
  studio: {
    board: { base: 172, grain: 1.9, loss: 0.045, hold: 40 },
    piece: { tones: [960, 1710], loss: 0.03, hold: 120, level: 0.35 },
    contact: 0.0014, edge: 0.08,
    scratch: { fall: 0.0012, low: 700, high: 3600, gain: 0.35 },
    settle: 0, clack: 0.22,
    room: { mix: 0.16, seconds: 0.55, tone: 2800 },
    chime: { partials: [[1, 1, 1], [2, 0.14, 0.6], [5.4, 0.16, 0.15], [9.8, 0.05, 0.06]], ring: 0.27, contact: 0.0009, octave: 1 },
    level: -2,
  },
};

/** Pawns are light and high, kings heavy and low: [weight, pitch]. */
const PIECE: Record<PieceKind, [number, number]> = {
  p: [0.82, 1.3], n: [1, 1.05], b: [1, 1.1], r: [1.12, 0.94], q: [1.18, 0.88], k: [1.24, 0.84],
};

// the notes used, all from one scale (C, D, E, G, A), so any two of them sound right together
const C4 = 261.63;
const NOTE = { A3: 220, C4, D4: 293.66, E4: 329.63, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.26, G5: 783.99, C6: 1046.5 };
/** Studio: one note per file. */
const FILE_NOTE = [NOTE.C4, NOTE.D4, NOTE.E4, NOTE.G4, NOTE.A4, NOTE.C5, NOTE.D5, NOTE.E5];

/** Seconds of each sound, before the room's echo. */
const LENGTH: Record<SoundKind, number> = {
  move: 0.24, capture: 0.32, check: 0.62, castle: 0.36, promote: 0.95, win: 1.9, loss: 1.8, draw: 1.35, end: 1.2,
  error: 0.24, solved: 0.95, missed: 0.5, low: 0.95,
};
/** How loud each sound should be to the ear, in decibels: a capture stands out, a mistake stays quiet. */
const LOUD: Record<SoundKind, number> = {
  move: -17, capture: -14.5, check: -15.5, castle: -16.5, promote: -16, win: -16, loss: -18, draw: -17.5, end: -17,
  error: -21, solved: -16.5, missed: -19.5, low: -21,
};

const fileOf = (sq?: string) => (sq ? Math.max(0, Math.min(7, sq.charCodeAt(0) - 97)) : 3);
const rankOf = (sq?: string) => (sq ? Math.max(0, Math.min(7, Number(sq[1]) - 1)) : 3);

/** One dry sound: everything that touches, rings and chimes, before the room and the loudness. */
function dry(set: OwnSet, kind: SoundKind, rate: number, place: Place): Float32Array {
  const v = VOICES[set];
  const studio = set === 'studio';
  const out = new Float32Array(Math.ceil(rate * (LENGTH[kind] * (studio ? 1.5 : 1) + v.room.seconds * 0.7)));
  const file = fileOf(place.square);
  const rank = rankOf(place.square);
  const seed = 1 + file * 8 + rank;

  /** A piece set down on the board. */
  const knock = (at: number, force: number, piece: PieceKind = place.piece ?? 'n', f = file) => {
    const [weight, pitch] = PIECE[piece];
    const g = force * weight;
    const board = plate(v.board, (f + 0.5) / 8, (rank + 0.5) / 8);
    const own: Tone[] = v.piece.tones.map((t, i) => ({ f: t * pitch, tau: 1 / (Math.PI * t * v.piece.loss + v.piece.hold), a: v.piece.level * 0.8 ** i }));
    // a harder push is also a shorter one
    const soft = push(rate, (v.contact * weight ** 0.3) / force ** 0.2);
    strike(out, rate, at, board, soft, g);
    strike(out, rate, at, own, soft, g);
    if (v.edge) strike(out, rate, at, [...board.filter((t) => t.f > 500), ...own], push(rate, 0.00022), g * v.edge);
    if (v.under) strike(out, rate, at, v.under.tones, push(rate, v.under.contact), g);
    scratch(out, rate, at, { rise: 0.0002, ...v.scratch, gain: v.scratch.gain * g, seed: seed * 31 + Math.round(at * 1000) });
    if (v.settle) strike(out, rate, at + 0.027 + 0.004 * weight + (seed % 5) * 0.0011, [...board, ...own], push(rate, v.contact * 0.6), g * v.settle);
  };
  /** Piece against piece: small, high and hard. */
  const clack = (at: number, force: number) => {
    const own: Tone[] = v.piece.tones.flatMap((t) => [t * 1.12, t * 1.41].map((f, i) => ({ f, tau: 1 / (Math.PI * f * v.piece.loss + v.piece.hold), a: 1 - 0.3 * i })));
    strike(out, rate, at, own, push(rate, v.contact * 0.42), force);
    scratch(out, rate, at, { rise: 0.0002, ...v.scratch, gain: v.scratch.gain * force * 0.8, seed: seed * 17 });
  };
  /** One chime note. `short`: how much of its normal ring it keeps. */
  const note = (at: number, f: number, gain: number, short = 1) => {
    const f0 = f * v.chime.octave;
    const ring = v.chime.ring * Math.sqrt(440 / f0) * short;
    strike(out, rate, at, v.chime.partials.map(([times, a, share]) => ({ f: f0 * times, tau: ring * share, a })), push(rate, v.chime.contact), gain);
  };
  /** Studio's own way to set a piece down: the note of its file on a soft tap. */
  const tuned = (at: number, force: number, f = file) => {
    knock(at, 0.34 * force);
    note(at, FILE_NOTE[f], 0.62 * force, 0.8);
  };

  switch (kind) {
    case 'move':
      if (studio) tuned(0, 1);
      else knock(0, 1);
      break;
    case 'capture': // the pieces touch, then the new one lands, harder
      clack(0, v.clack);
      if (studio) {
        tuned(0.045, 1.25);
        note(0.045, FILE_NOTE[file] / 1.5, 0.5, 0.8);
      } else knock(0.045, 1.4);
      break;
    case 'check': // the move, and one clear note over it
      if (studio) tuned(0, 1);
      else knock(0, 1);
      note(studio ? 0.085 : 0.03, studio ? FILE_NOTE[file] * 2 : NOTE.E5, studio ? 0.5 : 0.5, 0.6);
      break;
    case 'castle': // two pieces, one after the other, with a short slide between them
      if (studio) {
        tuned(0, 0.9, Math.max(0, file - 1));
        tuned(0.12, 1);
      } else {
        knock(0, 0.85, 'r', Math.max(0, file - 1));
        scratch(out, rate, 0.03, { rise: 0.035, fall: 0.012, low: 500, high: 2200, gain: 0.05, seed: 5 });
        knock(0.125, 1, 'k');
      }
      break;
    case 'promote': // the pawn lands, and the queen rises
      knock(0, studio ? 0.4 : 0.8, 'p');
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => note(0.05 + i * 0.062, f, 0.34 + 0.05 * i, 0.75));
      break;
    case 'win': // going up, and home
      note(0, NOTE.C4, 0.5);
      note(0.1, NOTE.E4, 0.52);
      note(0.2, NOTE.G4, 0.55);
      note(0.33, NOTE.C5, 0.62, 1.3);
      note(0.33, NOTE.E5, 0.3, 1.3);
      note(0.33, C4, 0.3, 1.3);
      break;
    case 'loss': // going down, quietly
      note(0, NOTE.A4, 0.5);
      note(0.18, NOTE.E4, 0.5);
      note(0.38, NOTE.A3, 0.55, 1.3);
      note(0.38, NOTE.C4, 0.3, 1.2);
      break;
    case 'draw': // the same again
      note(0, NOTE.G4, 0.5);
      note(0, NOTE.D4, 0.4);
      note(0.24, NOTE.G4, 0.42, 1.1);
      note(0.24, NOTE.D4, 0.34, 1.1);
      break;
    case 'end':
      note(0, NOTE.G4, 0.5);
      note(0.14, NOTE.C5, 0.52, 1.1);
      break;
    case 'solved': // two notes up, quick
      note(0, NOTE.G4, 0.5, 0.7);
      note(0.082, NOTE.C5, 0.6);
      break;
    case 'missed': // a low, soft step down
      note(0, NOTE.E4, 0.5, 0.35);
      note(0.12, NOTE.D4, 0.5, 0.4);
      break;
    case 'low': // a clock: tick, tock
      [0, 0.24, 0.48, 0.72].forEach((at, i) => {
        const f = i % 2 ? 940 : 1210;
        strike(out, rate, at, [{ f, tau: 0.011, a: 1 }, { f: f * 2.4, tau: 0.004, a: 0.35 }], push(rate, 0.0005), 0.5);
      });
      break;
    case 'error': // a dull bump: "that is not allowed"
      [0, 0.078].forEach((at, i) => strike(out, rate, at, [{ f: 268, tau: 0.017, a: 1 }, { f: 402, tau: 0.012, a: 0.6 }, { f: 590, tau: 0.008, a: 0.3 }], push(rate, 0.0024), i ? 0.75 : 1));
      break;
  }
  return out;
}

const gains = new Map<string, number>();
/** What brings a sound to its loudness: worked out once per set and kind, on the same square, so squares keep their own small differences. */
function gainOf(set: OwnSet, kind: SoundKind, rate: number, file: number): number {
  // Studio's notes differ from file to file, so each file gets its own
  const at: Place = set === 'studio' ? { square: `${'abcdefgh'[file]}4` } : {};
  const key = `${set}:${kind}:${rate}:${at.square ?? ''}`;
  let g = gains.get(key);
  if (g === undefined) {
    const d = dry(set, kind, rate, at);
    cutLow(d, rate);
    const s = room(d, rate, VOICES[set].room);
    g = 10 ** ((LOUD[kind] + VOICES[set].level - loudness(s, rate)) / 20);
    gains.set(key, g);
  }
  return g;
}

/** The loudest a sound may get (1 is the end of the scale); sharp tops above it are rounded off. */
const TOP = 0.89;

/** Makes one sound, left and right, as numbers between -1 and 1. Same input, same output. */
export function renderSound(set: OwnSet, kind: SoundKind, rate: number, place: Place = {}): Stereo {
  const d = dry(set, kind, rate, place);
  cutLow(d, rate);
  const out = room(d, rate, VOICES[set].room);
  const g = gainOf(set, kind, rate, fileOf(place.square));
  const fade = Math.round(rate * 0.02);
  for (const ch of out) {
    for (let i = 0; i < ch.length; i++) {
      let x = ch[i] * g;
      const size = Math.abs(x);
      if (size > 0.6) x = Math.sign(x) * (0.6 + (TOP - 0.6) * Math.tanh((size - 0.6) / (TOP - 0.6)));
      const tail = ch.length - 1 - i;
      ch[i] = x * (tail < fade ? tail / fade : 1);
    }
  }
  return out;
}

export { loudness, peakOf };
