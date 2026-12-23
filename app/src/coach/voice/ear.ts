// Hears when he talks and when he pauses, from loudness alone (no network). Pure: the loudness of one short frame after the other
// goes in, "he begins" and "he pauses" come out. A pause never ends his turn: it only closes one piece of what he says.

/** All the numbers of it, in one place. */
export const EAR = {
  /** Length of one frame. */
  FRAME_MS: 20,
  /** At the start it only learns how noisy the room is. */
  CALIBRATE_MS: 300,
  /** Louder than this from the first moment is his voice, as far as it can tell: a loud room is learned soon (STEADY_MS), a word that was missed is gone. */
  FLOOR_MOST: 0.01,
  /** He talks when it stays clearly above the noise for this long. */
  START_MS: 120,
  /** Even without any pause a piece is closed here (the service would do it at 36 seconds). */
  LONGEST_MS: 30_000,
  /** Whoever talks takes a breath: a sound that never gets quiet for this long is a noise in the room, and is learned as one. */
  STEADY_MS: 10_000,
  /** "Clearly above": this many times the noise to begin (about +10 dB)... */
  START_RATIO: 3,
  /** ...and this many times to count as still talking. */
  KEEP_RATIO: 2,
  /** Nothing quieter than this is a voice. */
  MIN_LEVEL: 0.008,
  /** How fast the noise level follows the room: falls fast, rises slowly. */
  FLOOR_FALL: 0.1,
  FLOOR_RISE: 0.01,
} as const;

export class Ear {
  private state: 'learning' | 'quiet' | 'talking' = 'learning';
  private floor = 0;
  private floorMost: number = EAR.FLOOR_MOST;
  private learned = 0;
  private loudMs = 0;
  private quietMs = 0;
  private pieceMs = 0;
  /** Since it was last quiet, if only for a moment. */
  private steadyMs = 0;

  constructor(private readonly frameMs: number = EAR.FRAME_MS) {}

  /** The noise of the room as it has learned it. */
  get noise(): number { return this.floor; }
  get talking(): boolean { return this.state === 'talking'; }
  /** Nothing is heard: no voice, and no sound that might become one. */
  get idle(): boolean { return this.state !== 'talking' && this.loudMs === 0; }
  /** How long he has talked in this piece, without the quiet at its end. */
  get spokeMs(): number { return this.state === 'talking' ? this.pieceMs - this.quietMs : 0; }

  /** Listens afresh. It keeps what it knows of the room, unless it is told to learn it again. */
  reset(learn = false): void {
    if (learn) { this.floor = 0; this.learned = 0; this.floorMost = EAR.FLOOR_MOST; }
    this.state = this.learned * this.frameMs >= EAR.CALIBRATE_MS ? 'quiet' : 'learning';
    this.loudMs = this.quietMs = this.pieceMs = this.steadyMs = 0;
  }

  /** One frame. `pauseMs`: this much quiet closes the piece he is saying. */
  push(level: number, pauseMs: number): 'begins' | 'pauses' | null {
    const lv = Number.isFinite(level) && level > 0 ? level : 0;
    if (this.state === 'learning') {
      this.floor += (lv - this.floor) / ++this.learned;
      if (this.learned * this.frameMs >= EAR.CALIBRATE_MS) {
        this.state = 'quiet';
        this.floor = Math.min(this.floor, this.floorMost);
      }
      return null;
    }
    if (this.state === 'quiet') {
      if (lv > Math.max(EAR.MIN_LEVEL, this.floor * EAR.START_RATIO)) {
        this.loudMs += this.frameMs;
        if (this.loudMs < EAR.START_MS) return null;
        this.state = 'talking';
        this.pieceMs = this.steadyMs = this.loudMs;
        this.quietMs = 0;
        return 'begins';
      }
      this.loudMs = 0;
      this.floor += (lv - this.floor) * (lv < this.floor ? EAR.FLOOR_FALL : EAR.FLOOR_RISE);
      return null;
    }
    this.pieceMs += this.frameMs;
    const quiet = lv <= Math.max(EAR.MIN_LEVEL, this.floor * EAR.KEEP_RATIO);
    this.quietMs = quiet ? this.quietMs + this.frameMs : 0;
    this.steadyMs = quiet ? 0 : this.steadyMs + this.frameMs;
    if (this.steadyMs >= EAR.STEADY_MS) {
      this.reset(true);
      this.floorMost = 1;
      return 'pauses';
    }
    if (this.quietMs < pauseMs && this.pieceMs < EAR.LONGEST_MS) return null;
    this.reset();
    return 'pauses';
  }
}

/** How loud a frame of samples is (root mean square), 0 to 1. */
export function loudness(samples: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  return samples.length ? Math.sqrt(s / samples.length) : 0;
}
