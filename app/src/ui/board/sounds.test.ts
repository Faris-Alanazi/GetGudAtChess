import { describe, expect, it } from 'vitest';
import { loudness, peakOf } from './sound/voices';
import { renderSound, type OwnSet, type PieceKind, type SoundKind } from './sound/voices';
import { DEFAULT_VOLUME, SOUND_KINDS, SOUND_SETS, gainFor } from './sounds';

const RATE = 48000;
const SETS: OwnSet[] = ['walnut', 'marble', 'velvet', 'studio'];

/** Where the energy sits on average, in Hz (a slow Fourier sum over a coarse row of pitches is enough). */
function brightness([l]: [Float32Array, Float32Array], from = 0, seconds = 0.12): number {
  const n = Math.min(l.length - from, Math.round(seconds * RATE));
  let top = 0;
  let sum = 0;
  for (let f = 60; f < 9000; f *= 1.09) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const w = (2 * Math.PI * f * i) / RATE;
      re += l[from + i] * Math.cos(w);
      im += l[from + i] * Math.sin(w);
    }
    const p = (re * re + im * im) * f; // each step is a wider band
    top += p * Math.log(f);
    sum += p;
  }
  return Math.exp(top / sum);
}
/** Seconds until the sound has fallen 40 decibels under its loudest point for good. */
function ringTime([l]: [Float32Array, Float32Array]): number {
  let top = 0;
  for (const v of l) top = Math.max(top, Math.abs(v));
  for (let i = l.length - 1; i >= 0; i--) if (Math.abs(l[i]) > top / 100) return i / RATE;
  return 0;
}

describe('the sounds of every set', () => {
  it('are whole numbers of a sound: nothing broken, never too loud, no click at the start or the end', () => {
    for (const set of SETS) {
      for (const { id } of SOUND_KINDS) {
        const s = renderSound(set, id, RATE, { square: 'd5', piece: 'q' });
        const where = `${set} ${id}`;
        expect(s[0].every(Number.isFinite) && s[1].every(Number.isFinite), where).toBe(true);
        expect(peakOf(s), where).toBeLessThanOrEqual(0.9);
        expect(peakOf(s), where).toBeGreaterThan(0.04);
        expect(Math.abs(s[0][0]), where).toBeLessThan(0.08);
        expect(Math.abs(s[0].at(-1)!), where).toBeLessThan(0.0005);
      }
    }
  });

  it('are the same every time they are made', () => {
    const a = renderSound('walnut', 'capture', RATE, { square: 'c6', piece: 'n' });
    const b = renderSound('walnut', 'capture', RATE, { square: 'c6', piece: 'n' });
    expect(Array.from(a[0].slice(0, 4000))).toEqual(Array.from(b[0].slice(0, 4000)));
  });

  it('a move is a short knock, not a tone (Studio plays a note on purpose)', () => {
    for (const set of SETS) {
      const t = ringTime(renderSound(set, 'move', RATE));
      if (set === 'studio') expect(t).toBeLessThan(1);
      else expect(t, set).toBeLessThan(0.2);
    }
  });

  it('taking is louder than moving, and a slip is quieter than both', () => {
    for (const set of SETS) {
      const loud = (k: SoundKind) => loudness(renderSound(set, k, RATE), RATE);
      expect(loud('capture') - loud('move'), set).toBeGreaterThan(2);
      expect(loud('error'), set).toBeLessThan(loud('move') - 2);
      expect(loud('missed'), set).toBeLessThan(loud('solved'));
    }
  });

  it('from dark to bright: Velvet, Walnut, Marble', () => {
    const b = (set: OwnSet) => brightness(renderSound(set, 'move', RATE));
    expect(b('velvet')).toBeLessThan(b('walnut') * 0.8);
    expect(b('walnut')).toBeLessThan(b('marble') * 0.8);
    expect(b('walnut')).toBeGreaterThan(250); // a laptop's small speakers cannot play less
    expect(b('walnut')).toBeLessThan(1200); // the recorded set it replaces sat near 2300 Hz and hissed
  });

  it('every square and piece sounds a little different, but never like another set', () => {
    for (const set of ['walnut', 'marble', 'velvet'] as OwnSet[]) {
      const all = ['a1', 'd4', 'h8', 'b7', 'g3'].map((square) => loudness(renderSound(set, 'move', RATE, { square, piece: 'n' }), RATE));
      expect(Math.max(...all) - Math.min(...all), set).toBeGreaterThan(0.2);
      expect(Math.max(...all) - Math.min(...all), set).toBeLessThan(4);
      const byPiece = (piece: PieceKind) => loudness(renderSound(set, 'move', RATE, { square: 'e4', piece }), RATE);
      expect(byPiece('k'), set).toBeGreaterThan(byPiece('p')); // a king is heavier than a pawn
    }
  });

  it("Studio: every file has its own note, higher to the right, and the same loudness", () => {
    const row = 'abcdefgh'.split('').map((f) => renderSound('studio', 'move', RATE, { square: `${f}4`, piece: 'n' }));
    const pitch = row.map((s) => brightness(s, Math.round(0.1 * RATE), 0.2));
    for (let i = 1; i < pitch.length; i++) expect(pitch[i], `file ${i}`).toBeGreaterThan(pitch[i - 1]);
    const loud = row.map((s) => loudness(s, RATE));
    expect(Math.max(...loud) - Math.min(...loud)).toBeLessThan(0.5);
  });

  it('works at the other common sample rates', () => {
    for (const rate of [44100, 96000]) {
      const s = renderSound('walnut', 'move', rate);
      expect(Math.abs(loudness(s, rate) - loudness(renderSound('walnut', 'move', RATE), RATE))).toBeLessThan(0.7);
    }
  });
});

describe('the choice of sounds', () => {
  it('offers four sets and Off, each with a line that says what it is', () => {
    expect(SOUND_SETS.map((s) => s.id)).toEqual(['walnut', 'marble', 'velvet', 'studio', 'off']);
    for (const s of SOUND_SETS) expect(s.about, s.id).toMatch(/\.$/);
  });

  it('the volume goes from silence to a little more than usual', () => {
    expect(gainFor(0)).toBe(0);
    expect(gainFor(DEFAULT_VOLUME)).toBe(1);
    expect(gainFor(40)).toBeCloseTo(0.25, 5); // half way down is clearly quieter, not just a little
    // the loudest tap of every set still fits when the slider is at the top: no crackle
    for (const set of SETS) for (const { id } of SOUND_KINDS) expect(gainFor(100) * peakOf(renderSound(set, id, RATE)), `${set} ${id}`).toBeLessThan(1);
    expect(gainFor(500)).toBe(gainFor(100));
  });
});
