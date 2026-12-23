// How the app makes its sounds: no recordings, only maths that follows what really happens on a board.
//   1. A piece touches the board: a push of about a thousandth of a second. Felt makes it longer, and a longer push has
//      fewer bright tones; stone makes it shorter.
//   2. The push makes the board and the piece ring, each in a few dozen tones of its own. In wood the high tones die
//      away much faster than the low ones (that is what makes wood sound like wood), in stone nearly together, in felt
//      at once. Where on the board the piece lands decides which tones ring most, so every square sounds a little different.
//   3. The room answers: quiet echoes within a few hundredths of a second.
// Everything here is plain numbers in and out (tested in sound.test.ts); sounds.ts plays the result.

/** One tone of a ringing thing: its pitch (Hz), how long it takes to fall to about a third (seconds), how loud it is. */
export interface Tone { f: number; tau: number; a: number }
export type Stereo = [Float32Array, Float32Array];

/** A small repeatable random source, so a sound is the same every time it is made. */
export function randomSource(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The push of a contact: half a wave `seconds` long. Its sum is always 1: a longer push is softer, not weaker. */
export function push(rate: number, seconds: number): Float32Array {
  const n = Math.max(2, Math.round(rate * seconds));
  const out = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] = Math.sin((Math.PI * (i + 0.5)) / n);
  for (let i = 0; i < n; i++) out[i] /= sum;
  return out;
}

/** Lets tones ring after a push at `at` seconds (each tone is a small swinging weight, moved on sample by sample). */
export function strike(out: Float32Array, rate: number, at: number, tones: readonly Tone[], x: Float32Array, gain = 1): void {
  const start = Math.max(0, Math.round(at * rate));
  for (const t of tones) {
    if (t.f >= rate * 0.45 || t.a === 0) continue;
    const r = Math.exp(-1 / (t.tau * rate));
    const w = (2 * Math.PI * t.f) / rate;
    const c = 2 * r * Math.cos(w);
    const d = r * r;
    const b = t.a * gain * Math.sin(w);
    let y1 = 0;
    let y2 = 0;
    const end = Math.min(out.length - start, x.length + Math.ceil(t.tau * rate * 8));
    for (let i = 0; i < end; i++) {
      const y = c * y1 - d * y2 + (i < x.length ? b * x[i] : 0);
      y2 = y1;
      y1 = y;
      out[start + i] += y;
    }
  }
}

/** Noise between two pitches: the tiny scratch of a contact, or a piece sliding (slower rise and fall). */
export function scratch(out: Float32Array, rate: number, at: number, o: { rise: number; fall: number; low: number; high: number; gain: number; seed: number }): void {
  const rnd = randomSource(o.seed);
  const aHigh = 1 - Math.exp((-2 * Math.PI * o.high) / rate);
  const aLow = 1 - Math.exp((-2 * Math.PI * o.low) / rate);
  const start = Math.max(0, Math.round(at * rate));
  const n = Math.min(out.length - start, Math.ceil((o.rise + o.fall * 7) * rate));
  let h1 = 0;
  let h2 = 0;
  let l = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = t < o.rise ? 0.5 - 0.5 * Math.cos((Math.PI * t) / o.rise) : Math.exp(-(t - o.rise) / o.fall);
    h1 += aHigh * (rnd() * 2 - 1 - h1);
    h2 += aHigh * (h1 - h2);
    l += aLow * (h2 - l);
    out[start + i] += (h2 - l) * env * o.gain;
  }
}

/**
 * The tones of a board: a plate, stiffer along the grain than across it. `base` is its lowest tone, `loss` how much of
 * a swing is lost each time (wood 0.03, stone 0.005, felt 0.1), `hold` how fast everything dies because a piece stands
 * on it. x and y (0 to 1): where the piece lands.
 */
export function plate(o: { base: number; grain: number; loss: number; hold: number }, x: number, y: number, top = 8500): Tone[] {
  const out: Tone[] = [];
  const mix = Math.sqrt(o.grain);
  const one = Math.sqrt(o.grain + 2 * mix + 1);
  // the middle part of the plate only: a real board lies on a table and its edges are not clamped
  const px = 0.34 + 0.32 * x;
  const py = 0.34 + 0.32 * y;
  for (let m = 1; m <= 7; m++) {
    for (let n = 1; n <= 7; n++) {
      const f = (o.base * Math.sqrt(m ** 4 * o.grain + 2 * mix * m * m * n * n + n ** 4)) / one;
      if (f > top) continue;
      const shape = Math.sin(m * Math.PI * px) * Math.sin(n * Math.PI * py);
      out.push({ f, tau: 1 / (Math.PI * f * o.loss + o.hold), a: shape * (f / (f + 350)) });
    }
  }
  return out;
}

/** The quiet echo of a small room, a little different left and right. The straight sound stays in the middle. */
export function room(dry: Float32Array, rate: number, o: { mix: number; seconds: number; tone: number }): Stereo {
  const left = Float32Array.from(dry);
  const right = Float32Array.from(dry);
  if (o.mix <= 0) return [left, right];
  const wait = [0.0071, 0.0113, 0.0167, 0.0229].map((s) => Math.round(s * rate) | 1);
  const line = wait.map((n) => new Float32Array(n));
  const keep = wait.map((n) => 10 ** ((-3 * n) / rate / o.seconds));
  const soft = 1 - Math.exp((-2 * Math.PI * o.tone) / rate);
  const at = [0, 0, 0, 0];
  const lp = [0, 0, 0, 0];
  const first = Math.round(0.004 * rate);
  for (let i = 0; i < dry.length; i++) {
    const x = i >= first ? dry[i - first] : 0;
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      lp[k] += soft * (line[k][at[k]] - lp[k]);
      sum += lp[k] * keep[k];
    }
    left[i] += o.mix * (lp[0] - lp[2]);
    right[i] += o.mix * (lp[1] - lp[3]);
    for (let k = 0; k < 4; k++) {
      line[k][at[k]] = x + lp[k] * keep[k] - sum / 2;
      at[k] = (at[k] + 1) % wait[k];
    }
  }
  return [left, right];
}

/** A second-order filter, in place. */
function filter(d: Float32Array, b: number[], a: number[]): void {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i];
    const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    d[i] = y;
  }
}

/** Takes away what is too low to hear (and only makes small speakers work). */
export function cutLow(d: Float32Array, rate: number, f = 85): void {
  const k = Math.tan((Math.PI * f) / rate);
  const n = 1 / (1 + Math.SQRT2 * k + k * k);
  filter(d, [n, -2 * n, n], [2 * (k * k - 1) * n, (1 - Math.SQRT2 * k + k * k) * n]);
}

/**
 * How loud a sound is to an ear, in decibels: its loudest 60 thousandths of a second, with the weighting that
 * broadcasters use (ITU-R BS.1770: the ear hears middle and high tones better than low ones).
 */
export function loudness([l, r]: Stereo, rate: number): number {
  const weigh = (d: Float32Array) => {
    const out = Float32Array.from(d);
    const f0 = 1681.974450955533;
    const g = 3.999843853973347;
    const q = 0.7071752369554196;
    const k = Math.tan((Math.PI * f0) / rate);
    const vh = 10 ** (g / 20);
    const vb = vh ** 0.4996667741545416;
    const a0 = 1 + k / q + k * k;
    filter(out, [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0], [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]);
    const k2 = Math.tan((Math.PI * 38.13547087602444) / rate);
    const q2 = 0.5003270373238773;
    const b0 = 1 + k2 / q2 + k2 * k2;
    filter(out, [1, -2, 1], [(2 * (k2 * k2 - 1)) / b0, (1 - k2 / q2 + k2 * k2) / b0]);
    return out;
  };
  const a = weigh(l);
  const b = weigh(r);
  const n = Math.max(1, Math.round(0.06 * rate));
  let sum = 0;
  let top = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * a[i] + b[i] * b[i];
    if (i >= n) sum -= a[i - n] * a[i - n] + b[i - n] * b[i - n];
    if (sum > top) top = sum;
  }
  return -0.691 + 10 * Math.log10(top / n + 1e-12);
}

export const peakOf = (s: Stereo): number => s.reduce((m, d) => d.reduce((x, v) => Math.max(x, Math.abs(v)), m), 0);
