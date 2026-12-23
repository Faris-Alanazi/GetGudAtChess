// Talking hands-free, without a microphone, a listening service or a coach: everything is made up here, and the clock too.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EAR, Ear } from './ear';
import { LINE, LiveLine, type Line, type LineEvents } from './line';
import { micErrorText } from './mic';
import { VOICE, VoiceMode, type VoiceDeps, type VoiceState } from './voiceMode';

const F = EAR.FRAME_MS, QUIET = 0.002, TALK = 0.08;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

// ---------- the ear ----------

/** So many milliseconds of one loudness; what was heard, and when. */
function listen(ear: Ear, level: number, ms: number, pause: number = VOICE.PAUSE_MS): string[] {
  const out: string[] = [];
  for (let t = F; t <= ms; t += F) { const e = ear.push(level, pause); if (e) out.push(`${e} ${t}`); }
  return out;
}
const inRoom = (noise = QUIET): Ear => { const e = new Ear(); listen(e, noise, 500); return e; };

describe('hearing when he talks', () => {
  it('nothing in a quiet room, and nothing in a noisy one', () => {
    expect(listen(new Ear(), QUIET, 10_000)).toEqual([]);
    const e = new Ear();
    expect(listen(e, 0.02, 20_000)).toEqual([]);
    expect(e.noise).toBeCloseTo(0.02);
    expect(e.idle).toBe(true);
  });
  it('he talks from the very first moment: that is no noise of the room', () => {
    const e = new Ear();
    expect(listen(e, TALK, 1500)).toEqual([`begins ${EAR.CALIBRATE_MS + EAR.START_MS}`]);
    expect(listen(e, QUIET, 1500)).toEqual([`pauses ${VOICE.PAUSE_MS}`]);
    // a very loud room sounds the same at first, and is learned after a while
    const loud = new Ear();
    expect(listen(loud, 0.05, 40_000).map((x) => x.split(' ')[0])).toEqual(['begins', 'pauses']);
    expect(loud.noise).toBeCloseTo(0.05);
  });
  it('one word: it begins, and pauses after as much quiet as is asked for', () => {
    for (const pause of [VOICE.QUICK_MS, VOICE.PAUSE_MS]) {
      const e = inRoom();
      expect(listen(e, TALK, 500)).toEqual([`begins ${EAR.START_MS}`]);
      expect(e.spokeMs).toBe(500);
      expect(listen(e, QUIET, 3000, pause)).toEqual([`pauses ${Math.ceil(pause / F) * F}`]);
      expect(e.talking).toBe(false);
    }
  });
  it('a click is no word, and a breath between two words is no pause', () => {
    const e = inRoom();
    expect(listen(e, TALK, 80)).toEqual([]);
    expect(listen(e, QUIET, 500)).toEqual([]);
    listen(e, TALK, 600);
    expect([...listen(e, QUIET, 700), ...listen(e, TALK, 600)]).toEqual([]);
    expect(e.spokeMs).toBe(1900);
  });
  it('who talks without a pause is cut before the service does it, and is heard on at once', () => {
    const e = inRoom();
    const talk = (ms: number) => { const out: string[] = []; for (let t = 0; t < ms; t += 400) out.push(...listen(e, TALK, 300), ...listen(e, QUIET, 100)); return out.map((x) => x.split(' ')[0]); };
    expect(talk(EAR.LONGEST_MS + 1500)).toEqual(['begins', 'pauses', 'begins']);
  });
  it('a noise that never stops is learned as the room', () => {
    const e = inRoom();
    expect(listen(e, 0.04, EAR.STEADY_MS + 5000).map((x) => x.split(' ')[0])).toEqual(['begins', 'pauses']);
    expect(e.idle).toBe(true);
    expect(listen(e, 0.4, 300)).toEqual([`begins ${EAR.START_MS}`]);
  });
});

// ---------- the line ----------

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: { audio_base_64: string; commit: boolean; sample_rate: number }[] = [];
  closed = false;
  constructor(public url: string) {}
  send(x: string) { this.sent.push(JSON.parse(x)); }
  close() { if (!this.closed) { this.closed = true; this.onclose?.(); } }
  says(message_type: string, more: Record<string, unknown> = {}) { this.onmessage?.({ data: JSON.stringify({ message_type, ...more }) } as MessageEvent); }
  /** Seconds of sound that arrived. */
  get seconds() { return this.sent.reduce((n, x) => n + atob(x.audio_base_64).length / 2 / x.sample_rate, 0); }
  get cuts() { return this.sent.filter((x) => x.commit).length; }
}
function dialled(address: (rate: number) => Promise<string> = async (rate) => `wss://there/?rate=${rate}`) {
  const sockets: FakeSocket[] = [], heard: string[] = [];
  const line = new LiveLine(16_000, address, { live: (t) => heard.push(`~${t}`), piece: (t) => heard.push(t), failed: (w) => heard.push(`! ${w}`) },
    (url) => { const s = new FakeSocket(url); sockets.push(s); return s as never; });
  const talk = (ms: number) => { for (let t = 0; t < ms; t += F) line.sound(new Int16Array(320).fill(1000)); };
  return { line, sockets, heard, talk, soon: () => vi.advanceTimersByTimeAsync(0) };
}

describe('the line to the listening service', () => {
  it('what he says while it is still being opened goes out as soon as it is open', async () => {
    const d = dialled();
    d.talk(700);
    d.line.cut();
    await d.soon();
    expect(d.sockets).toHaveLength(1);
    expect(d.sockets[0].url).toBe('wss://there/?rate=16000');
    expect(d.sockets[0].sent).toEqual([]);
    d.sockets[0].onopen!();
    expect(d.sockets[0].seconds).toBeCloseTo(0.7);
    expect(d.sockets[0].cuts).toBe(1);
    expect(d.sockets[0].sent.at(-1)).toEqual({ message_type: 'input_audio_chunk', audio_base_64: '', commit: true, sample_rate: 16_000 });
    expect(d.line.waiting).toBe(1);
    d.sockets[0].says('partial_transcript', { text: 'Why is' });
    d.sockets[0].says('committed_transcript', { text: 'Why is my bishop bad?' });
    expect(d.heard).toEqual(['~Why is', 'Why is my bishop bad?']);
    expect(d.line.waiting).toBe(0);
  });
  it('goes out in bits of a tenth of a second, and a cut never comes with too little sound', async () => {
    const d = dialled();
    await d.soon();
    d.sockets[0].onopen!();
    d.talk(90);
    expect(d.sockets[0].sent).toHaveLength(1);
    d.line.cut();
    expect(d.sockets[0].seconds * 1000).toBeGreaterThanOrEqual(LINE.LEAST_MS);
    d.talk(400);
    d.line.cut();
    expect(d.sockets[0].cuts).toBe(2);
  });
  it('is held open with a little silence while he thinks', async () => {
    const d = dialled();
    await d.soon();
    d.sockets[0].onopen!();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(d.sockets[0].sent.length).toBeGreaterThanOrEqual(6);
    expect(d.sockets[0].seconds).toBeLessThan(1);
    expect(d.sockets[0].cuts).toBe(0);
    d.line.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(d.sockets).toHaveLength(1);
  });
  it('breaks in the middle: the next one hears again what was not written down yet, and nothing twice', async () => {
    const d = dialled();
    await d.soon();
    const [a] = d.sockets;
    a.onopen!();
    d.talk(500); d.line.cut();
    a.says('committed_transcript', { text: 'First.' });
    d.talk(1000); d.line.cut(); d.talk(200);
    a.close();
    await d.soon();
    const b = d.sockets[1];
    b.onopen!();
    expect(b.seconds).toBeCloseTo(1.2);
    expect(b.cuts).toBe(1);
    b.says('committed_transcript', { text: 'Second.' });
    expect(d.heard).toEqual(['First.', 'Second.']);
  });
  it('hangs up while nothing is said: a new one is only opened when he talks again', async () => {
    const d = dialled();
    await d.soon();
    d.sockets[0].onopen!();
    d.sockets[0].close();
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.sockets).toHaveLength(1);
    d.talk(200);
    await d.soon();
    expect(d.sockets).toHaveLength(2);
    expect(d.heard).toEqual([]);
  });
  it('does not work at all: he is told once, in plain words', async () => {
    const d = dialled();
    d.talk(200);
    await d.soon();
    d.sockets[0].close();
    await d.soon();
    d.sockets[1].close();
    await d.soon();
    expect(d.heard).toEqual([expect.stringMatching(/^! I can't hear you: the listening service does not answer/)]);
    d.talk(2000);
    await d.soon();
    expect(d.sockets).toHaveLength(2);
  });
  it('no credit, or a key that is not accepted: no second try', async () => {
    for (const [type, words] of [['quota_exceeded', /no credit left/], ['auth_error', /key was not accepted/]] as const) {
      const d = dialled();
      d.talk(200);
      await d.soon();
      d.sockets[0].onopen!();
      d.sockets[0].says(type, { error: 'something technical' });
      await d.soon();
      expect(d.heard).toEqual([expect.stringMatching(words)]);
      expect(d.sockets).toHaveLength(1);
    }
  });
  it('the app\'s own server says why there is no address', async () => {
    const d = dialled(async () => { throw new Error('The ElevenLabs key was not accepted.'); });
    await d.soon();
    d.talk(200);
    await d.soon();
    expect(d.heard).toEqual(['! The ElevenLabs key was not accepted.']);
  });
});

// ---------- the mode ----------

function room({ refuse, slowMic }: { refuse?: string; slowMic?: boolean } = {}) {
  const x = {
    states: [] as VoiceState[], pieces: [] as string[], live: [] as string[], errors: [] as string[], lines: [] as (Line & { on: LineEvents; ms: number; cuts: number; closed: boolean })[],
    micClosed: 0, stopped: 0, speaking: null as null | (() => void), frame: (_s: Int16Array, _l: number) => {}, lost: () => {}, allow: () => {},
    /** The words of a piece come back a quarter of a second after the cut. */
    answer: [] as string[],
  };
  const deps: VoiceDeps = {
    openMic: async (onFrame, onLost) => {
      if (slowMic) await new Promise<void>((r) => { x.allow = r; });
      if (refuse) throw Object.assign(new Error('no'), { name: refuse });
      x.frame = onFrame; x.lost = onLost;
      return { rate: 16_000, close: () => { x.micClosed++; } };
    },
    openLine: (_rate, on) => {
      const line = {
        on, ms: 0, cuts: 0, closed: false, waiting: 0,
        sound: (s: Int16Array) => { line.ms += s.length / 16; },
        cut: () => { line.cuts++; line.waiting++; setTimeout(() => { if (line.closed) return; line.waiting--; on.piece(x.answer.shift() ?? ''); }, 250); },
        close: () => { line.closed = true; },
      };
      x.lines.push(line);
      return line;
    },
    voiceIdle: () => (x.speaking ? new Promise((r) => { const before = x.speaking!; x.speaking = () => { before(); r(); }; }) : Promise.resolve()),
    voiceStop: () => { x.stopped++; },
    onState: (s) => x.states.push(s), onLevel: () => {}, onLive: (t) => x.live.push(t), onPiece: (t) => x.pieces.push(t), onError: (w) => x.errors.push(w),
  };
  const mode = new VoiceMode(deps);
  /** Sound of one loudness from the microphone, at the speed of speech. */
  const hear = async (level: number, ms: number) => { for (let t = 0; t < ms; t += F) { x.frame(new Int16Array(320), level); await vi.advanceTimersByTimeAsync(F); } };
  const begin = async () => { await mode.start(); await hear(QUIET, 600); };
  return Object.assign(x, { mode, hear, begin, line: () => x.lines.at(-1)! });
}

describe('talking hands-free', () => {
  it('he stops to think as often as he likes: every bit is written down, and it goes on listening', async () => {
    const r = room();
    await r.begin();
    r.answer = ['Why is my bishop bad?', 'I mean...', 'Send.'];
    await r.hear(TALK, 2000);
    await r.hear(QUIET, 20_000);
    await r.hear(TALK, 400);
    await r.hear(QUIET, 60_000);
    await r.hear(TALK, 400);
    await r.hear(QUIET, 1000);
    expect(r.pieces).toEqual(['Why is my bishop bad?', 'I mean...', 'Send.']);
    expect(r.mode.state).toBe('listening');
    expect(r.states).toEqual(['starting', 'listening']);
    expect(r.lines).toHaveLength(1);
  });
  it('the sound goes out only while he talks, with a little from before, so that no first word is cut off', async () => {
    const r = room();
    await r.begin();
    await r.hear(QUIET, 5000);
    expect(r.line().ms).toBe(0);
    await r.hear(TALK, 1000);
    await r.hear(QUIET, 3000);
    // half a second before, the word, and the quiet that ended it
    expect(r.line().ms).toBeGreaterThan(1000 + VOICE.QUICK_MS + 300);
    expect(r.line().ms).toBeLessThan(1000 + VOICE.PAUSE_MS + VOICE.BEFORE_MS + 100);
  });
  it('he talks at once after the press: his first word is there', async () => {
    const r = room();
    await r.mode.start();
    await r.hear(TALK, 1000);
    await r.hear(QUIET, 3000);
    expect(r.line().ms).toBeGreaterThanOrEqual(1000 + VOICE.QUICK_MS);
    expect(r.line().cuts).toBe(1);
  });
  it('a short word is closed quickly, a long thought only after a real pause, unless "send" may be coming', async () => {
    const after = async (talkMs: number, live?: string) => {
      const r = room();
      await r.begin();
      await r.hear(TALK, talkMs);
      if (live) r.line().on.live(live);
      let ms = 0;
      while (!r.line().cuts && ms < 5000) { await r.hear(QUIET, F); ms += F; }
      return ms;
    };
    expect(await after(400)).toBeCloseTo(VOICE.QUICK_MS, -2);
    expect(await after(4000)).toBeCloseTo(VOICE.PAUSE_MS, -2);
    expect(await after(4000, 'What should I play instead? Send')).toBeCloseTo(VOICE.QUICK_MS, -2);
    expect(await after(4000, 'What should I play')).toBeCloseTo(VOICE.PAUSE_MS, -2);
  });
  it('the coach answers, and then it listens again by itself; while he thinks and speaks nothing is heard', async () => {
    const r = room();
    await r.begin();
    r.mode.coachStarted(); // his message went off
    expect(r.mode.state).toBe('thinking');
    expect(r.line().closed).toBe(true);
    r.speaking = () => {};
    r.mode.coachSpeaking();
    expect(r.mode.state).toBe('speaking');
    void r.mode.coachDone();
    await r.hear(TALK, 3000); // his own voice, out of the loudspeaker
    expect(r.mode.state).toBe('speaking');
    expect(r.lines).toHaveLength(1);
    r.speaking!();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.mode.state).toBe('listening');
    expect(r.lines).toHaveLength(2);
    r.answer = ['And now?'];
    await r.hear(QUIET, 400);
    await r.hear(TALK, 500);
    await r.hear(QUIET, 1000);
    expect(r.pieces).toEqual(['And now?']);
  });
  it('two things the coach does at once: it waits for both', async () => {
    const r = room();
    await r.begin();
    r.mode.coachStarted(); r.mode.coachStarted();
    await r.mode.coachDone();
    expect(r.mode.state).toBe('thinking');
    await r.mode.coachDone();
    expect(r.mode.state).toBe('listening');
  });
  it('the button: starts, stops the coach in the middle of a sentence, and ends', async () => {
    const r = room();
    r.mode.press();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.mode.state).toBe('listening');
    r.mode.coachStarted();
    r.speaking = () => {};
    r.mode.coachSpeaking();
    void r.mode.coachDone();
    r.mode.press();
    expect([r.stopped, r.mode.state]).toEqual([1, 'listening']);
    // the late end of the answer that was stopped changes nothing
    r.speaking!();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.lines).toHaveLength(2);
    r.mode.press();
    expect([r.mode.state, r.micClosed]).toEqual(['off', 1]);
    expect(r.line().closed).toBe(true);
  });
  it('he presses the arrow in the middle of a sentence: its end is waited for, but never for long', async () => {
    const r = room();
    await r.begin();
    r.answer = ['Is my king safe?'];
    await r.hear(TALK, 1500);
    let done = false;
    void r.mode.finish().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect([done, r.pieces]).toEqual([true, ['Is my king safe?']]);
    // nothing on the way: at once
    await r.mode.finish();
    // the service is silent: a second and a half
    r.line().cut = () => { (r.line() as { waiting: number }).waiting++; };
    await r.hear(TALK, 500);
    done = false;
    void r.mode.finish().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(VOICE.FINISH_MS - 100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
  });
  it('half a sentence when the coach begins is gone, and so is what comes in late', async () => {
    const r = room();
    await r.begin();
    await r.hear(TALK, 1500);
    const old = r.line();
    old.on.live('Is my');
    r.mode.coachStarted();
    expect(r.live).toEqual(['Is my', '']);
    old.on.live('Is my king'); old.on.piece('Is my king safe?');
    expect([r.live.length, r.pieces]).toEqual([2, []]);
  });
  it('ten minutes without a word: it switches itself off and says so', async () => {
    const r = room();
    await r.begin();
    for (let m = 0; m < 9; m++) for (let t = 0; t < 60_000; t += F) r.frame(new Int16Array(320), QUIET);
    expect(r.mode.state).toBe('listening');
    for (let t = 0; t < 90_000; t += F) r.frame(new Int16Array(320), QUIET);
    expect([r.mode.state, r.micClosed]).toEqual(['off', 1]);
    expect(r.errors[0]).toMatch(/ten minutes/);
  });
  it('the microphone is refused, or unplugged, or the service fails: it ends, with plain words', async () => {
    const no = room({ refuse: 'NotAllowedError' });
    await no.mode.start();
    expect([no.mode.state, no.errors]).toEqual(['off', [expect.stringMatching(/blocked/)]]);
    expect(micErrorText({ name: 'NotFoundError' })).toMatch(/No microphone/);
    const gone = room();
    await gone.begin();
    gone.lost();
    expect([gone.mode.state, gone.errors]).toEqual(['off', [expect.stringMatching(/gone/)]]);
    const broke = room();
    await broke.begin();
    broke.line().on.failed('No credit.');
    expect([broke.mode.state, broke.errors, broke.micClosed]).toEqual(['off', ['No credit.'], 1]);
  });
  it('he presses again while the browser still asks for the microphone: it is let go at once', async () => {
    const r = room({ slowMic: true });
    r.mode.press();
    expect(r.mode.state).toBe('starting');
    r.mode.press();
    expect(r.mode.state).toBe('off');
    r.allow();
    await vi.advanceTimersByTimeAsync(0);
    expect([r.mode.state, r.micClosed, r.lines.length]).toEqual(['off', 1, 0]);
  });
  it('switched on while the coach is still busy: it listens when he is through', async () => {
    const r = room({ slowMic: true });
    r.mode.press();
    r.mode.coachStarted();
    r.allow();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.mode.state).toBe('thinking');
    await r.mode.coachDone();
    expect(r.mode.state).toBe('listening');
  });
});
