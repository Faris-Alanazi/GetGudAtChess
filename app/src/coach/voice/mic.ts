// The microphone itself, in the browser: short frames of sound, and how loud each one is. Nothing is recorded or kept.
import { LISTEN_RATES } from '../protocol';
import { EAR, loudness } from './ear';

export interface OpenMic {
  /** Samples in a second. */
  rate: number;
  close(): void;
}

const FRAMES = `registerProcessor('frames', class extends AudioWorkletProcessor {
  constructor() { super(); this.at = 0; this.frame = new Float32Array(Math.round(sampleRate * ${EAR.FRAME_MS / 1000})); }
  process(inputs) {
    const from = inputs[0][0];
    if (from) for (let i = 0; i < from.length; i++) {
      this.frame[this.at++] = from[i];
      if (this.at === this.frame.length) { this.port.postMessage(this.frame); this.at = 0; }
    }
    return true;
  }
});`;

export async function openMic(onFrame: (samples: Int16Array, level: number) => void, onLost: () => void): Promise<OpenMic> {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('This browser has no microphone.'), { name: 'NotFoundError' });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  let ctx: AudioContext | null = null;
  const close = () => {
    for (const t of stream.getTracks()) { t.onended = null; t.stop(); }
    void ctx?.close().catch(() => {});
    ctx = null;
  };
  try {
    let source: MediaStreamAudioSourceNode;
    try {
      ctx = new AudioContext({ sampleRate: LISTEN_RATES[0] });
      source = ctx.createMediaStreamSource(stream);
    } catch {
      // a browser that does not change the rate by itself: then the one of the computer
      void ctx?.close().catch(() => {});
      ctx = new AudioContext();
      source = ctx.createMediaStreamSource(stream);
    }
    const rate = ctx.sampleRate;
    if (!LISTEN_RATES.includes(rate)) throw new Error(`it gives ${rate} samples a second, which the listening service does not take`);
    const url = URL.createObjectURL(new Blob([FRAMES], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    const frames = new AudioWorkletNode(ctx, 'frames', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    frames.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (ctx) onFrame(Int16Array.from(e.data, (x) => Math.max(-1, Math.min(1, x)) * 32_767), loudness(e.data));
    };
    source.connect(frames);
    await ctx.resume();
    for (const t of stream.getAudioTracks()) t.onended = () => { close(); onLost(); };
    return { rate, close };
  } catch (e) {
    close();
    throw e;
  }
}

/** Why it did not start, in words for him. */
export function micErrorText(e: unknown): string {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked. Allow it for this page in the browser, then press the button again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Plug one in, then press the button again.';
  if (name === 'NotReadableError') return 'The microphone is busy in another program. Close it there, then press the button again.';
  const msg = e instanceof Error ? e.message : String(e);
  return msg ? `The microphone could not start: ${msg}` : 'The microphone could not start.';
}
