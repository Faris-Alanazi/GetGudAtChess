// The hands-free call, without a real microphone, voice service or model: everything is faked.
import { describe, expect, it } from 'vitest';
import { VAD, VoiceDetector, type VadEvent } from './voiceDetector';
import { CALL, CallController, meaningful, micErrorText, type CallDeps, type CallState, type Mic } from './callController';

const F = VAD.FRAME_MS;
const QUIET = 0.002;
const VOICE = 0.08;

/** Feeds `ms` of one loudness level; returns every event. */
function feed(d: VoiceDetector, level: number, ms: number, jitter = 0): VadEvent[] {
  const out: VadEvent[] = [];
  for (let t = 0; t < ms; t += F) out.push(...d.push(level + (jitter ? (Math.random() - 0.5) * jitter : 0)));
  return out;
}

function calibrated(level = QUIET): VoiceDetector {
  const d = new VoiceDetector();
  feed(d, level, VAD.CALIBRATE_MS + 200);
  return d;
}

describe('the voice detector', () => {
  it('hears nothing in silence', () => {
    const d = new VoiceDetector();
    expect(feed(d, QUIET, 10_000, 0.001)).toEqual([]);
  });

  it('hears one word: a start, then an end after the quiet', () => {
    const d = calibrated();
    const ev = [...feed(d, VOICE, 500), ...feed(d, QUIET, VAD.END_SILENCE_MS + 100)];
    expect(ev.map((e) => e.type)).toEqual(['start', 'end']);
    const end = ev[1] as Extract<VadEvent, { type: 'end' }>;
    expect(end.reason).toBe('silence');
    expect(end.speechMs).toBeGreaterThanOrEqual(480);
    expect(end.speechMs).toBeLessThanOrEqual(520);
  });

  it('does not end the sentence at a short pause inside it', () => {
    const d = calibrated();
    const ev = [
      ...feed(d, VOICE, 600), ...feed(d, QUIET, 700), ...feed(d, VOICE, 600), ...feed(d, QUIET, VAD.END_SILENCE_MS + 100),
    ];
    expect(ev.map((e) => e.type)).toEqual(['start', 'end']);
    expect((ev[1] as Extract<VadEvent, { type: 'end' }>).speechMs).toBeGreaterThanOrEqual(1880);
  });

  it('is not started by steady background noise', () => {
    const d = new VoiceDetector();
    expect(feed(d, 0.03, 20_000, 0.004)).toEqual([]);
    expect(d.noiseFloor).toBeGreaterThan(0.02);
  });

  it('cuts one utterance at 30 seconds', () => {
    const d = calibrated();
    const ev = feed(d, VOICE, VAD.MAX_UTTERANCE_MS + 1000);
    expect(ev.map((e) => e.type)).toEqual(['start', 'end']);
    expect((ev[1] as Extract<VadEvent, { type: 'end' }>).reason).toBe('max');
  });

  it('ignores a sound that is too short', () => {
    const d = calibrated();
    expect(feed(d, VOICE, 100)).toEqual([]); // a click: never even starts
    feed(d, QUIET, 500);
    const ev = [...feed(d, VOICE, 200), ...feed(d, QUIET, VAD.END_SILENCE_MS + 100)];
    expect(ev.map((e) => e.type)).toEqual(['start', 'discard']); // a cough: started, then thrown away
  });
});

// ---------- the call controller with fakes ----------

class FakeMic implements Mic {
  recording = false;
  closed = false;
  started = 0;
  discarded = 0;
  constructor(public onLevel: (lv: number) => void) {}
  startRecording() { this.recording = true; this.started++; }
  async stopRecording() { this.recording = false; return new Blob(['sound']); }
  discardRecording() { this.recording = false; this.discarded++; }
  close() { this.closed = true; this.recording = false; }
}

function setup(words: string[] = ['Why is knight takes on f4 bad?'], opts: { refuse?: boolean } = {}) {
  const states: CallState[] = [];
  const asked: string[] = [];
  const errors: string[] = [];
  let mic: FakeMic | null = null;
  let stopped = 0;
  let idle: () => void = () => {};
  let idleP: Promise<void> = Promise.resolve();
  const said = [...words];
  const deps: CallDeps = {
    openMic: async (onLevel) => {
      if (opts.refuse) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      mic = new FakeMic(onLevel);
      return mic;
    },
    transcribe: async () => said.shift() ?? '',
    ask: (t) => asked.push(t),
    speakerIdle: () => idleP,
    stopSpeaking: () => { stopped++; },
    onState: (s) => states.push(s),
    onError: (m) => errors.push(m),
  };
  const c = new CallController(deps);
  const talk = (ms: number, level = VOICE) => { for (let t = 0; t < ms; t += F) mic!.onLevel(level); };
  const quiet = (ms: number) => talk(ms, QUIET);
  /** The voice keeps "playing" until release() is called. */
  const holdVoice = () => { idleP = new Promise((r) => { idle = r; }); };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return {
    c, states, asked, errors, talk, quiet, holdVoice, flush,
    release: () => idle(), mic: () => mic!, stopped: () => stopped,
  };
}

/** The player says something: talk, then a pause long enough to end it. */
async function says(t: ReturnType<typeof setup>) {
  t.talk(800);
  t.quiet(VAD.END_SILENCE_MS + 60);
  await t.flush();
}

describe('the call', () => {
  it('goes listening, thinking, speaking, and listens again when the voice has finished', async () => {
    const t = setup();
    expect(await t.c.start()).toBe(true);
    t.quiet(VAD.CALIBRATE_MS + 100);
    expect(t.c.state).toBe('listening');
    expect(t.mic().recording).toBe(true);
    await says(t);
    expect(t.asked).toEqual(['Why is knight takes on f4 bad?']);
    expect(t.c.state).toBe('thinking');
    expect(t.mic().recording).toBe(false); // the coach never hears itself
    // the panel reports the coach's turn
    t.holdVoice();
    t.c.coachStarted();
    t.c.coachSpeaking();
    expect(t.c.state).toBe('speaking');
    const done = t.c.coachDone(true);
    await t.flush();
    expect(t.c.state).toBe('speaking'); // still playing
    t.release();
    await done;
    expect(t.c.state).toBe('listening');
    expect(t.mic().recording).toBe(true);
    expect(t.states).toEqual(['starting', 'listening', 'thinking', 'speaking', 'listening']);
  });

  it('ignores empty or meaningless words and keeps listening', async () => {
    const t = setup(['', '(background noise)', 'Show me']);
    await t.c.start();
    t.quiet(VAD.CALIBRATE_MS + 100);
    await says(t);
    expect(t.c.state).toBe('listening');
    await says(t);
    expect(t.c.state).toBe('listening');
    expect(t.asked).toEqual([]);
    await says(t);
    expect(t.asked).toEqual(['Show me']);
    expect(meaningful('uh')).toBe(true);
    expect(meaningful(' . ')).toBe(false);
  });

  it('Pause turns the microphone off and keeps the call; Resume listens again', async () => {
    const t = setup();
    await t.c.start();
    t.quiet(VAD.CALIBRATE_MS + 100);
    t.c.pause();
    expect(t.c.state).toBe('paused');
    expect(t.mic().recording).toBe(false);
    await says(t); // talking while paused is not heard
    expect(t.asked).toEqual([]);
    expect(t.mic().closed).toBe(false);
    t.c.resume();
    expect(t.c.state).toBe('listening');
    await says(t);
    expect(t.asked).toHaveLength(1);
  });

  it('Interrupt stops the voice and listens; the late end of that reply changes nothing', async () => {
    const t = setup();
    await t.c.start();
    t.quiet(VAD.CALIBRATE_MS + 100);
    await says(t);
    t.holdVoice();
    t.c.coachStarted();
    t.c.interrupt(); // not speaking yet: nothing happens
    expect(t.c.state).toBe('thinking');
    t.c.coachSpeaking();
    t.c.interrupt();
    expect(t.stopped()).toBe(1);
    expect(t.c.state).toBe('listening');
    await t.c.coachDone(true);
    expect(t.c.state).toBe('listening');
  });

  it('End call releases the microphone', async () => {
    const t = setup();
    await t.c.start();
    t.c.end();
    expect(t.c.state).toBe('ended');
    expect(t.mic().closed).toBe(true);
    expect(t.c.active).toBe(false);
  });

  it('ends by itself after three minutes without a word', async () => {
    const t = setup();
    await t.c.start();
    t.quiet(CALL.IDLE_END_MS + 1000);
    expect(t.c.state).toBe('ended');
    expect(t.mic().closed).toBe(true);
    expect(t.errors[0]).toContain('three minutes');
  });

  it('pauses instead of looping when the coach answers with an error (the daily limit)', async () => {
    const t = setup();
    await t.c.start();
    t.quiet(VAD.CALIBRATE_MS + 100);
    await says(t);
    t.c.coachStarted();
    await t.c.coachDone(false);
    expect(t.c.state).toBe('paused');
  });

  it('says plainly when the microphone is refused or missing', async () => {
    const t = setup([], { refuse: true });
    expect(await t.c.start()).toBe(false);
    expect(t.c.state).toBe('ended');
    expect(t.errors[0]).toContain('blocked');
    expect(micErrorText(Object.assign(new Error('x'), { name: 'NotFoundError' }))).toContain('No microphone');
  });
});
