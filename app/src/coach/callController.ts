// A hands-free "call" with the coach. The player talks; when they stop, their words go to the coach as if they had
// typed them; the coach answers aloud (and draws); when the coach has finished, it listens again.
// No React and no browser here: the microphone, speech-to-text, the chat and the speaker are passed in,
// so the whole flow is tested with fakes.
import { VAD, VoiceDetector, type VadEvent } from './voiceDetector';

export type CallState = 'off' | 'starting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'ended';

/** Words for the status line. */
export const CALL_STATUS: Record<CallState, string> = {
  off: 'Call off',
  starting: 'Starting…',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  paused: 'Paused',
  ended: 'Call ended',
};

export const CALL = {
  /** The call ends by itself after this long without a word from the player (counted while listening). */
  IDLE_END_MS: 3 * 60_000,
  /** While nothing is heard, the recording is restarted this often, so uploads stay small. */
  ROTATE_MS: 20_000,
} as const;

/** The microphone, opened. `onLevel` gets each frame's loudness while it is open. */
export interface Mic {
  startRecording(): void;
  stopRecording(): Promise<Blob>;
  discardRecording(): void;
  close(): void;
}

export interface CallDeps {
  openMic(onLevel: (level: number) => void): Promise<Mic>;
  transcribe(audio: Blob): Promise<string>;
  /** Sends the player's words exactly as if typed. The panel then reports the coach's turn back (coachStarted / coachDone). */
  ask(text: string): void;
  /** Resolves when the coach's voice has finished every queued sentence. */
  speakerIdle(): Promise<void>;
  /** Stops the voice now, and the rest of the reply being received. */
  stopSpeaking(): void;
  onState(state: CallState): void;
  onLevel?(level: number): void;
  onHeard?(text: string): void;
  onError?(message: string): void;
  frameMs?: number;
}

/** Words worth sending: at least two letters once sound tags like "(music)" or "[noise]" are removed. */
export function meaningful(text: string): boolean {
  const t = text.replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
  return t.length >= 2;
}

export function micErrorText(e: unknown): string {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked. Allow it for this page in the browser, then press the button again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Plug one in, then press the button again.';
  if (name === 'NotReadableError') return 'The microphone is busy in another program. Close it there, then press the button again.';
  const msg = e instanceof Error ? e.message : String(e);
  return msg ? `The microphone could not start: ${msg}` : 'The microphone could not start.';
}

export class CallController {
  state: CallState = 'off';
  private mic: Mic | null = null;
  private vad: VoiceDetector;
  private frameMs: number;
  private idleMs = 0;
  private sinceRotate = 0;
  /** Changes whenever the flow moves on, so a late answer from an older step is ignored. */
  private token = 0;
  private coachRuns = 0;

  constructor(private deps: CallDeps) {
    this.frameMs = deps.frameMs ?? VAD.FRAME_MS;
    this.vad = new VoiceDetector(this.frameMs);
  }

  get active(): boolean {
    return this.state !== 'off' && this.state !== 'ended';
  }

  private set(s: CallState) {
    if (this.state === s) return;
    this.state = s;
    this.deps.onState(s);
  }

  /** Opens the microphone and starts listening. Must be called from the player's tap (the browser asks for the microphone). */
  async start(): Promise<boolean> {
    if (this.active) return true;
    this.set('starting');
    try {
      this.mic = await this.deps.openMic((lv) => this.level(lv));
    } catch (e) {
      this.deps.onError?.(micErrorText(e));
      this.set('ended');
      return false;
    }
    if (this.state !== 'starting') {
      // ended while the browser was asking
      this.mic.close();
      this.mic = null;
      return false;
    }
    this.vad.reset(true);
    this.idleMs = 0;
    this.listen();
    return true;
  }

  private listen() {
    if (!this.mic || !this.active) return;
    this.token++;
    this.vad.reset();
    this.sinceRotate = 0;
    this.mic.startRecording();
    this.set('listening');
  }

  /** One frame of loudness from the microphone. */
  level(lv: number): void {
    if (this.state !== 'listening') return;
    this.deps.onLevel?.(lv);
    for (const ev of this.vad.push(lv)) this.onVad(ev);
    if (this.state !== 'listening') return;
    if (this.vad.idle) {
      this.idleMs += this.frameMs;
      this.sinceRotate += this.frameMs;
      if (this.idleMs >= CALL.IDLE_END_MS) {
        this.deps.onError?.('Nobody spoke for three minutes, so I stopped listening. Press the microphone when you want to talk.');
        this.end();
        return;
      }
      if (this.sinceRotate >= CALL.ROTATE_MS) {
        this.mic?.discardRecording();
        this.mic?.startRecording();
        this.sinceRotate = 0;
      }
    } else {
      this.idleMs = 0;
    }
  }

  private onVad(ev: VadEvent) {
    if (ev.type === 'start') {
      this.idleMs = 0;
      return;
    }
    if (ev.type === 'discard') {
      this.mic?.discardRecording();
      this.mic?.startRecording();
      this.sinceRotate = 0;
      return;
    }
    void this.heard();
  }

  /** The player stopped talking: turn their words into text and send them. */
  private async heard() {
    if (!this.mic) return;
    const token = ++this.token;
    this.set('thinking');
    let text = '';
    try {
      const audio = await this.mic.stopRecording();
      if (token !== this.token) return;
      text = (await this.deps.transcribe(audio)).trim();
    } catch (e) {
      if (token !== this.token) return;
      this.deps.onError?.(e instanceof Error ? e.message : String(e));
      this.listen();
      return;
    }
    if (token !== this.token || !this.active) return;
    if (!meaningful(text)) {
      this.listen();
      return;
    }
    this.deps.onHeard?.(text);
    this.deps.ask(text);
    // the panel now reports coachStarted / coachDone; until then the microphone stays off
  }

  // ----- the coach's turns, from any source (the player's words, a review button, the app) -----

  /** A coach call has started: the microphone stops listening, so the coach never hears itself. */
  coachStarted(): void {
    if (!this.active) return;
    this.coachRuns++;
    if (this.state === 'listening') {
      this.token++;
      this.mic?.discardRecording();
    }
    if (this.state !== 'paused') this.set('thinking');
  }

  /** The coach's voice started a sentence. */
  coachSpeaking(): void {
    if (this.state === 'thinking') this.set('speaking');
  }

  /** A coach call has finished. When its voice has finished too, listening starts again by itself. */
  async coachDone(ok: boolean): Promise<void> {
    if (!this.active) return;
    this.coachRuns = Math.max(0, this.coachRuns - 1);
    if (this.state !== 'thinking' && this.state !== 'speaking') return; // interrupted or paused meanwhile
    if (!ok) {
      // an error (for example the daily limit): stop listening rather than loop
      this.pause();
      return;
    }
    if (this.coachRuns > 0) return; // another call is waiting in line
    const token = this.token;
    await this.deps.speakerIdle();
    if (token !== this.token || this.coachRuns > 0) return;
    if (this.state === 'thinking' || this.state === 'speaking') this.listen();
  }

  /** Microphone off; the call stays. */
  pause(): void {
    if (!this.active || this.state === 'paused' || this.state === 'starting') return;
    this.token++;
    if (this.state === 'listening') this.mic?.discardRecording();
    this.set('paused');
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.idleMs = 0;
    this.listen();
  }

  /** Only while the coach speaks: stop the voice and listen. */
  interrupt(): void {
    if (this.state !== 'speaking') return;
    this.deps.stopSpeaking();
    this.coachRuns = 0;
    this.listen();
  }

  /** Ends the call and releases the microphone. */
  end(): void {
    if (this.state === 'off' || this.state === 'ended') return;
    this.token++;
    this.coachRuns = 0;
    const mic = this.mic;
    this.mic = null;
    if (mic) {
      try {
        mic.discardRecording();
      } catch {
        /* fine */
      }
      mic.close();
    }
    this.set('ended');
  }
}
