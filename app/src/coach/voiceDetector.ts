// Hears when the player talks, from loudness alone (no network). Pure: loudness frames in, events out.
// The microphone code measures the loudness (RMS, 0..1) of each short frame and feeds it here.

/** All the numbers of the detector, in one place. */
export const VAD = {
  /** Length of one loudness frame. */
  FRAME_MS: 20,
  /** At the start the detector only learns the room's noise level. */
  CALIBRATE_MS: 300,
  /** Speech starts when the loudness stays clearly above the noise for this long. */
  START_MS: 150,
  /** Speech ends after this much quiet. */
  END_SILENCE_MS: 1100,
  /** Sounds shorter than this are ignored (a cough, a click). */
  MIN_SPEECH_MS: 300,
  /** One utterance is cut here. */
  MAX_UTTERANCE_MS: 30_000,
  /** "Clearly above": this many times the noise level to start (about +10 dB)... */
  START_RATIO: 3,
  /** ...and this many times to count as still talking. */
  KEEP_RATIO: 2,
  /** Never treat anything quieter than this as voice. */
  MIN_LEVEL: 0.008,
  /** How fast the noise level follows the room: falls fast, rises slowly. */
  FLOOR_FALL: 0.1,
  FLOOR_RISE: 0.01,
} as const;

export type VadEvent =
  | { type: 'start'; atMs: number }
  | { type: 'end'; atMs: number; speechMs: number; reason: 'silence' | 'max' }
  | { type: 'discard'; atMs: number; reason: 'too_short' };

type State = 'calibrating' | 'quiet' | 'speech';

export class VoiceDetector {
  private state: State = 'calibrating';
  private t = 0;
  private floor = 0;
  private calSum = 0;
  private calN = 0;
  private loudRun = 0;
  private quietRun = 0;
  private startAt = 0;
  private lastLoudAt = 0;

  constructor(private readonly frameMs: number = VAD.FRAME_MS) {}

  /** The noise level it has learned. */
  get noiseFloor(): number {
    return this.floor;
  }

  /** True while nothing is being heard (no speech and no sound that might become speech). */
  get idle(): boolean {
    return this.state !== 'speech' && this.loudRun === 0;
  }

  get speaking(): boolean {
    return this.state === 'speech';
  }

  /** Starts listening again. Keeps the learned noise level unless asked to learn it again. */
  reset(recalibrate = false): void {
    this.state = recalibrate || this.floor === 0 ? 'calibrating' : 'quiet';
    if (recalibrate) {
      this.floor = 0;
      this.calSum = 0;
      this.calN = 0;
    }
    this.t = 0;
    this.loudRun = 0;
    this.quietRun = 0;
  }

  /** Feeds one frame's loudness; returns what happened. */
  push(level: number): VadEvent[] {
    const lv = Number.isFinite(level) && level > 0 ? level : 0;
    this.t += this.frameMs;
    const out: VadEvent[] = [];

    if (this.state === 'calibrating') {
      this.calSum += lv;
      this.calN++;
      this.floor = this.calSum / this.calN;
      if (this.calN * this.frameMs >= VAD.CALIBRATE_MS) this.state = 'quiet';
      return out;
    }

    if (this.state === 'quiet') {
      const loud = lv > Math.max(VAD.MIN_LEVEL, this.floor * VAD.START_RATIO);
      if (loud) {
        this.loudRun += this.frameMs;
        if (this.loudRun >= VAD.START_MS) {
          this.state = 'speech';
          this.startAt = this.t - this.loudRun;
          this.lastLoudAt = this.t;
          this.quietRun = 0;
          out.push({ type: 'start', atMs: this.startAt });
        }
      } else {
        this.loudRun = 0;
        const a = lv < this.floor ? VAD.FLOOR_FALL : VAD.FLOOR_RISE;
        this.floor += (lv - this.floor) * a;
      }
      return out;
    }

    // speech
    const still = lv > Math.max(VAD.MIN_LEVEL, this.floor * VAD.KEEP_RATIO);
    if (still) {
      this.quietRun = 0;
      this.lastLoudAt = this.t;
    } else {
      this.quietRun += this.frameMs;
    }
    if (this.t - this.startAt >= VAD.MAX_UTTERANCE_MS) {
      out.push({ type: 'end', atMs: this.t, speechMs: this.t - this.startAt, reason: 'max' });
      this.reset(true); // a long sound may be a new noise in the room: learn the noise level again
      return out;
    }
    if (this.quietRun >= VAD.END_SILENCE_MS) {
      const speechMs = this.lastLoudAt - this.startAt;
      if (speechMs < VAD.MIN_SPEECH_MS) out.push({ type: 'discard', atMs: this.t, reason: 'too_short' });
      else out.push({ type: 'end', atMs: this.t, speechMs, reason: 'silence' });
      this.state = 'quiet';
      this.loudRun = 0;
      this.quietRun = 0;
    }
    return out;
  }
}

/** Loudness (RMS) of one frame of samples, 0..1. */
export function rms(samples: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return samples.length ? Math.sqrt(s / samples.length) : 0;
}
