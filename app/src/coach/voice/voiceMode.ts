// Talking with the coach hands-free. One press, and he talks for as long as he likes: his words appear in the field, and a pause never
// sends them. When he says "send" (box.ts) the message goes off, the coach answers aloud, and then it listens again, until the
// next press. It never listens while the coach thinks or speaks, so the coach never hears himself.
// No React and no browser here: the microphone, the line and the coach's voice are passed in, so all of it is tested with fakes.
import { maySend } from './box';
import { EAR, Ear } from './ear';
import type { Line, LineEvents } from './line';
import { micErrorText, type OpenMic } from './mic';

export type VoiceState = 'off' | 'starting' | 'listening' | 'thinking' | 'speaking';

export const VOICE = {
  /** This much quiet closes a piece in the middle of a thought... */
  PAUSE_MS: 1000,
  /** ...and this much when it is short ("send"), when it ends with "send", or when it has grown long. */
  QUICK_MS: 450,
  SHORT_MS: 1200,
  LONG_MS: 15_000,
  /** The sound just before he was heard goes along, or the beginning of the first word is missing. */
  BEFORE_MS: 500,
  /** The last of the coach's voice is still in the room. */
  ECHO_MS: 200,
  /** The last words are waited for when he presses the arrow in the middle of a sentence. */
  FINISH_MS: 1500,
  /** It switches itself off after this long without a word. */
  ALONE_MS: 10 * 60_000,
} as const;

export interface VoiceDeps {
  openMic(onFrame: (samples: Int16Array, level: number) => void, onLost: () => void): Promise<OpenMic>;
  openLine(rate: number, on: LineEvents): Line;
  /** Resolves when the coach's voice has said everything. */
  voiceIdle(): Promise<void>;
  /** Stops the coach's voice, and the rest of the answer that is still coming in. */
  voiceStop(): void;
  onState(s: VoiceState): void;
  onLevel(level: number): void;
  /** What he is saying, while he says it. */
  onLive(text: string): void;
  /** What he said between two pauses. */
  onPiece(text: string): void;
  onError(words: string): void;
}

export class VoiceMode {
  state: VoiceState = 'off';
  private mic: OpenMic | null = null;
  private line: Line | null = null;
  private readonly ear = new Ear();
  private before: Int16Array[] = [];
  private live = '';
  private sendSoon = false;
  private deafMs = 0;
  private aloneMs = 0;
  /** Changes whenever it goes on, so that a late answer to an older step counts for nothing. */
  private step = 0;
  private coachRuns = 0;
  private finished: (() => void)[] = [];

  constructor(private readonly deps: VoiceDeps) {}

  get on(): boolean { return this.state !== 'off'; }

  private set(s: VoiceState): void {
    if (this.state === s) return;
    this.state = s;
    if (s !== 'listening') this.deps.onLevel(0);
    this.deps.onState(s);
  }

  /** The one button: starts it; while the coach speaks, stops him and listens; else ends it. */
  press(): void {
    if (!this.on) void this.start();
    else if (this.state === 'speaking') this.interrupt();
    else this.end();
  }

  /** From his press: the browser asks for the microphone. */
  async start(): Promise<void> {
    if (this.on) return;
    const step = ++this.step;
    this.coachRuns = 0;
    this.set('starting');
    try {
      const mic = await this.deps.openMic((samples, level) => this.frame(samples, level), () => this.lost());
      if (step !== this.step) return mic.close(); // he pressed again while the browser was asking
      this.mic = mic;
    } catch (e) {
      if (step !== this.step) return;
      this.set('off');
      return this.deps.onError(micErrorText(e));
    }
    this.ear.reset(true);
    if (this.coachRuns > 0) return this.set('thinking');
    this.listen();
    this.deafMs = 0; // nobody has spoken here yet but him
  }

  end(): void {
    if (!this.on) return;
    this.step++;
    this.quiet();
    this.mic?.close();
    this.mic = null;
    this.set('off');
  }

  private lost(): void {
    this.end();
    this.deps.onError('The microphone is gone. Plug it in again, then press the button.');
  }

  private listen(): void {
    if (!this.mic) return;
    this.step++;
    this.ear.reset();
    this.before = [];
    this.deafMs = VOICE.ECHO_MS;
    this.aloneMs = 0;
    // opened before he says a word, so that the first one is there at once
    const line: Line = this.deps.openLine(this.mic.rate, {
      live: (text) => { if (this.line === line) this.hears(text); },
      piece: (text) => {
        if (this.line !== line) return;
        this.hears('');
        this.deps.onPiece(text);
        if (!line.waiting) this.settle();
      },
      failed: (words) => {
        if (this.line !== line) return;
        this.end();
        this.deps.onError(words);
      },
    });
    this.line = line;
    this.set('listening');
  }

  private hears(text: string): void {
    if (this.live === text) return;
    this.live = text;
    this.sendSoon = maySend(text);
    this.deps.onLive(text);
  }

  /** It listens no more. What stands in the field stays there; what was only half said is gone. */
  private quiet(): void {
    this.line?.close();
    this.line = null;
    this.hears('');
    this.settle();
  }

  private settle(): void {
    const f = this.finished;
    this.finished = [];
    for (const go of f) go();
  }

  private pauseMs(): number {
    const spoke = this.ear.spokeMs;
    return this.sendSoon || spoke < VOICE.SHORT_MS || spoke > VOICE.LONG_MS ? VOICE.QUICK_MS : VOICE.PAUSE_MS;
  }

  /** One frame of sound from the microphone. */
  private frame(samples: Int16Array, level: number): void {
    const { line, ear } = this;
    if (this.state !== 'listening' || !line) return;
    if (this.deafMs > 0) { this.deafMs -= EAR.FRAME_MS; return; }
    this.deps.onLevel(level);
    const talked = ear.talking;
    const now = ear.push(level, this.pauseMs());
    if (talked) line.sound(samples);
    else {
      this.before.push(samples);
      if (this.before.length > VOICE.BEFORE_MS / EAR.FRAME_MS) this.before.shift();
    }
    if (now === 'begins') {
      for (const b of this.before) line.sound(b);
      this.before = [];
    } else if (now === 'pauses') line.cut();
    this.aloneMs = ear.idle ? this.aloneMs + EAR.FRAME_MS : 0;
    if (this.aloneMs >= VOICE.ALONE_MS) {
      this.end();
      this.deps.onError('I heard nothing for ten minutes, so I stopped listening. Press the microphone when you want to talk.');
    }
  }

  /** He presses the arrow or Enter: what he is saying at this moment is written down to its end first. */
  finish(): Promise<void> {
    const { line } = this;
    if (this.state !== 'listening' || !line) return Promise.resolve();
    if (this.ear.talking) { line.cut(); this.ear.reset(); }
    if (!line.waiting) return Promise.resolve();
    return new Promise((done) => {
      const late = setTimeout(done, VOICE.FINISH_MS);
      this.finished.push(() => { clearTimeout(late); done(); });
    });
  }

  // ----- what the coach does, whatever set it off (his words, a button of the page, the app itself) -----

  coachStarted(): void {
    this.coachRuns++;
    if (!this.on || this.state === 'starting') return;
    this.step++;
    this.quiet();
    this.set('thinking');
  }

  /** The coach's voice has begun a sentence. */
  coachSpeaking(): void {
    if (this.state === 'thinking') this.set('speaking');
  }

  /** The coach is through. When his voice is, too, it listens again; also after an answer that failed: he can say it once more. */
  async coachDone(): Promise<void> {
    this.coachRuns = Math.max(0, this.coachRuns - 1);
    if (this.coachRuns > 0 || (this.state !== 'thinking' && this.state !== 'speaking')) return;
    const { step } = this;
    await this.deps.voiceIdle();
    if (step === this.step && !this.coachRuns) this.listen();
  }

  /** While the coach speaks: he is stopped, and it listens. */
  private interrupt(): void {
    this.deps.voiceStop();
    this.coachRuns = 0;
    this.listen();
  }
}
