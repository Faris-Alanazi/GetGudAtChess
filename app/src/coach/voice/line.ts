// The line to the listening service (ElevenLabs, with his own key): sound goes out while he talks, and his words come back while he
// still talks. The app's own server gives the address, with a pass that works once; the key never comes to the browser. When
// the line breaks, a new one is opened and hears again what the old one had not written down yet: nothing he said is lost.

export interface LineEvents {
  /** What he is saying, as far as it is understood. It can still change. */
  live(text: string): void;
  /** One piece is written down, once for every cut. Empty: it was no word. */
  piece(text: string): void;
  /** It does not work, also not at the second try: why, in words for him. */
  failed(words: string): void;
}
export interface Line {
  sound(samples: Int16Array): void;
  /** He pauses: what he said so far is one piece. */
  cut(): void;
  close(): void;
  /** Pieces that are cut and not written down yet. */
  readonly waiting: number;
}

export const LINE = {
  /** Sound goes out in bits of this length. */
  BIT_MS: 100,
  /** Without any sound the service hangs up after 15 seconds, so a bit of silence goes out in time. */
  STILL_MS: 8000,
  /** A cut with less sound than this since the last one ends the line. */
  LEAST_MS: 320,
  /** So many lines may break one after the other before he is told. */
  TRIES: 2,
} as const;

/** What is wrong for good: there is no point in trying again. */
const OVER: Record<string, string> = {
  auth_error: 'Your ElevenLabs key was not accepted. Check it in Settings, under Keys.',
  quota_exceeded: 'Your ElevenLabs account has no credit left, so I can\'t hear you. You can type to me.',
  unaccepted_terms: 'ElevenLabs wants you to accept its terms first: sign in at elevenlabs.io once.',
};
const NO_LINE = 'I can\'t hear you: the listening service does not answer. Press the microphone to try again, or type to me.';

type Socket = Pick<WebSocket, 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose' | 'onerror'>;

export class LiveLine implements Line {
  private socket: Socket | null = null;
  private isOpen = false;
  private closed = false;
  private broken = 0;
  /** What the service has not written down yet: the sound, and where it was cut. */
  private left: (Int16Array | 'cut')[] = [];
  private bit: Int16Array[] = [];
  private bitMs = 0;
  private sinceCutMs = 0;
  private lastSent = Date.now();
  private readonly pulse: ReturnType<typeof setInterval>;

  /** `address`: asks the app's server for a new one; it throws the words for him when it cannot give one. */
  constructor(private readonly rate: number, private readonly address: (rate: number) => Promise<string>, private readonly on: LineEvents,
    private readonly dial: (url: string) => Socket = (url) => new WebSocket(url)) {
    this.pulse = setInterval(() => { if (this.isOpen && Date.now() - this.lastSent >= LINE.STILL_MS) this.send(this.silence(LINE.BIT_MS)); }, 1000);
    void this.connect();
  }

  get waiting(): number { return this.left.filter((x) => x === 'cut').length; }

  sound(samples: Int16Array): void {
    if (this.closed) return;
    this.bit.push(samples);
    this.bitMs += (samples.length / this.rate) * 1000;
    if (this.bitMs >= LINE.BIT_MS) this.flush();
  }

  cut(): void {
    if (this.closed) return;
    if (this.sinceCutMs + this.bitMs < LINE.LEAST_MS) this.sound(this.silence(LINE.LEAST_MS - this.sinceCutMs - this.bitMs));
    this.flush();
    this.put('cut');
    this.sinceCutMs = 0;
  }

  close(): void {
    this.closed = true;
    this.isOpen = false;
    this.left = [];
    clearInterval(this.pulse);
    this.socket?.close();
    this.socket = null;
  }

  private silence(ms: number): Int16Array { return new Int16Array(Math.ceil((ms / 1000) * this.rate)); }

  private flush(): void {
    if (!this.bit.length) return;
    const all = new Int16Array(this.bit.reduce((n, b) => n + b.length, 0));
    let at = 0;
    for (const b of this.bit) { all.set(b, at); at += b.length; }
    this.sinceCutMs += this.bitMs;
    this.bit = [];
    this.bitMs = 0;
    this.put(all);
  }

  private put(x: Int16Array | 'cut'): void {
    this.left.push(x);
    if (this.isOpen) this.send(x);
    else if (!this.socket) void this.connect();
  }

  private send(x: Int16Array | 'cut'): void {
    this.lastSent = Date.now();
    this.socket?.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: x === 'cut' ? '' : base64(x), commit: x === 'cut', sample_rate: this.rate }));
  }

  private connecting = false;
  private async connect(): Promise<void> {
    if (this.connecting || this.closed) return;
    this.connecting = true;
    let url: string;
    try {
      url = await this.address(this.rate);
    } catch (e) {
      this.connecting = false;
      // the app's own server has said why
      return this.gone(e instanceof TypeError || !(e instanceof Error) ? '' : e.message);
    }
    this.connecting = false;
    if (this.closed) return;
    const s = this.dial(url);
    this.socket = s;
    let why = '';
    s.onopen = () => {
      if (this.socket !== s) return;
      this.isOpen = true;
      for (const x of this.left) this.send(x);
    };
    s.onmessage = (e: MessageEvent) => {
      if (this.socket !== s) return;
      let m: { message_type?: string; text?: string; error?: string };
      try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
      const type = m.message_type ?? '';
      if (type === 'partial_transcript') this.on.live(m.text ?? '');
      else if (type === 'committed_transcript') {
        this.broken = 0;
        this.left.splice(0, this.left.indexOf('cut') + 1);
        this.on.piece(m.text ?? '');
      } else if (OVER[type]) { why = OVER[type]; this.broken = LINE.TRIES; s.close(); }
    };
    s.onerror = () => { /* what follows is a close */ };
    s.onclose = () => { if (this.socket === s) this.gone(why); };
  }

  /** The line broke. What is still to be written down goes to the next one. */
  private gone(why: string): void {
    this.socket = null;
    this.isOpen = false;
    if (this.closed) return;
    this.broken++;
    if (this.broken >= LINE.TRIES) {
      this.close();
      return this.on.failed(why || NO_LINE);
    }
    if (this.left.length) void this.connect();
  }
}

function base64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
}
