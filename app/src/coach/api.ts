// Browser side of the coach: talks only to this app's own server (/api/coach, /api/voice).
// No keys here: the server holds them.
import type { ProfileSpeed } from '../contracts/types';
import type { BoardStateMsg, CoachAction, CoachEvent, CoachMode, CoachStatus, LessonTurn, MoveFacts, PlayContext, SentenceDraw, SessionRow } from './protocol';

const HEADERS = { 'Content-Type': 'application/json', 'x-coach-client': '1' };

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* keep */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const coachApi = {
  status: () => fetch('/api/coach/status').then((r) => json<CoachStatus>(r)),
  saveSettings: (p: Record<string, unknown>) =>
    fetch('/api/coach/settings', { method: 'POST', headers: HEADERS, body: JSON.stringify(p) }).then((r) => json<CoachStatus>(r)),
  incidents: () => fetch('/api/coach/incidents').then((r) => json<IncidentRow[]>(r)),
  voices: () => fetch('/api/voice/voices').then((r) => json<VoiceRow[]>(r)),
  session: (id: string) => fetch(`/api/coach/session/${encodeURIComponent(id)}`).then((r) => (r.status === 404 ? null : json<SessionInfo>(r))),
  sessions: () => fetch('/api/coach/sessions').then((r) => json<SessionRow[]>(r)),

  /** Everything the coach is given before it says a word, for one kind of session. */
  knows: (mode: CoachMode) => fetch(`/api/coach/knows?mode=${mode}`).then((r) => json<CoachKnowsInfo>(r)),
  /** Every message of a past conversation, exactly as sent. */
  sessionMessages: (id: string) => fetch(`/api/coach/session/${encodeURIComponent(id)}/messages`).then((r) => json<SessionMessages>(r)),
  /** The engine's facts about the player's last move in a game on the Play page: the engine only, no AI and no cost. */
  moveFacts: (play: PlayContext, signal?: AbortSignal, check?: 'fast' | 'standard') =>
    fetch('/api/play/facts', { method: 'POST', headers: HEADERS, body: JSON.stringify({ play, check }), signal }).then((r) => json<MoveFacts>(r)),
  /** It is his turn in this position: the engine starts to look at it while he thinks. Nothing waits for it, and nothing is lost when it fails. */
  prepareMove: (fen: string, check?: 'fast' | 'standard') =>
    fetch('/api/play/prepare', { method: 'POST', headers: HEADERS, body: JSON.stringify({ fen, check }) }).then(() => undefined, () => undefined),
  end: (sessionId: string) =>
    fetch('/api/coach/end', { method: 'POST', headers: HEADERS, body: JSON.stringify({ sessionId }) }).then((r) => json<{ summary: string; notes: number; costUsd: number }>(r)),
  async tts(text: string, voiceId?: string, signal?: AbortSignal): Promise<Blob> {
    const res = await fetch('/api/voice/tts', { method: 'POST', headers: HEADERS, body: JSON.stringify({ text, voiceId }), signal });
    if (!res.ok) await json(res);
    return res.blob();
  },
  /** Where the page sends what he says (one line, for a quarter of an hour), and gets the words back while he talks. */
  listenAt: (rate: number): Promise<string> =>
    fetch('/api/voice/listen', { method: 'POST', headers: HEADERS, body: JSON.stringify({ rate }) }).then((r) => json<{ url: string }>(r)).then((x) => x.url),
  /** One coach turn. Calls `onEvent` for each event as it arrives. */
  async chat(body: {
    sessionId: string; gameId?: string; message: string; board?: BoardStateMsg;
    mode?: CoachMode; play?: PlayContext;
    /** mode 'lesson': where the lesson stands (with gameId for a saved game, with play for a game in progress). */
    lesson?: LessonTurn;
    /** mode 'talk': "Tell me more" after the explanation of his evaluation; the server adds the numbers of the Progress page. */
    explain?: ProfileSpeed;
    /** What was said on the page since his last message to the server (the answers the app gives by itself), oldest first. */
    said?: { who: 'coach' | 'you'; text: string }[];
    /** mode 'play': how the coach talks to him (the lesson has it in its turn). */
    style?: LessonTurn['style'];
  }, onEvent: (e: CoachEvent) => void, signal?: AbortSignal): Promise<void> {
    const res = await fetch('/api/coach/chat', { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal });
    if (!res.ok || !res.body) await json(res);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            onEvent(JSON.parse(line.slice(6)) as CoachEvent);
          } catch {
            /* skip a broken line */
          }
        }
      }
    }
  },
};

export interface IncidentRow {
  id: string; sessionId: string; gameId?: string; at: number; kind: string; tool?: string; attempted: string; reason: string;
}
export interface VoiceRow { id: string; name: string; sampleUrl?: string; description?: string }
/** See server/coach/knows.ts. */
export interface CoachKnowsInfo {
  mode: CoachMode;
  pages: { name: string; text: string }[];
  playerFile: string;
  tools: { name: string; description: string }[];
  tokens: { pages: number; playerFile: number; tools: number; total: number };
  contextWindow: number;
  model: string;
  cost: { first: number; later: number };
}
export interface SessionMessages {
  id: string;
  mode: CoachMode;
  messages: { from: 'app' | 'coach'; parts: { kind: 'text' | 'tool_call' | 'tool_result' | 'thinking'; text: string }[] }[];
}

export interface SessionInfo {
  id: string; mode?: CoachMode; gameId?: string; costUsd: number; incidents: number; lastContextTokens: number; ended: boolean; summary?: string;
  transcript: {
    id: string; role: 'owner' | 'coach' | 'app'; text: string; at: number; ply?: number; fen?: string; draw?: SentenceDraw;
    /** A position that stood beside his words in an open talk; the text of the line is its title. */
    position?: Extract<CoachAction, { type: 'position' }>;
  }[];
}

export const INCIDENT_WORDS: Record<string, string> = {
  refused_action: 'A board action was refused',
  bad_tool_input: 'A check request was not valid',
  withheld_sentence: 'A sentence was stopped before you saw it',
  fallback_line: 'The coach gave up and said a safe line',
  refusal: 'The coach declined to answer',
  note_refused: 'A coach note was refused',
};

// ---------- the voice in the browser ----------

/** Speaks sentences one after another, fetching the next while the current one plays. */
export class Speaker {
  enabled = true;
  voiceId?: string;
  private queue: { text: string; audio?: Promise<Blob | null>; onStart?: () => void }[] = [];
  private current: HTMLAudioElement | null = null;
  private url: string | null = null;
  private busy = false;
  private ctrl = new AbortController();
  private waiters: (() => void)[] = [];
  /** Set by "Interrupt": the rest of the reply being received is not spoken. Cleared when a new reply starts. */
  held = false;
  onError?: (msg: string) => void;

  /** Queues a sentence. `onStart` runs when it starts playing (to show its drawing then). */
  say(text: string, onStart?: () => void) {
    if (!this.enabled || this.held) return;
    this.queue.push({ text, onStart });
    void this.pump();
  }

  private fetchAudio(item: { text: string; audio?: Promise<Blob | null> }) {
    const signal = this.ctrl.signal;
    item.audio ??= coachApi.tts(item.text, this.voiceId, signal).catch((e: unknown) => {
      if (!signal.aborted) this.onError?.(e instanceof Error ? e.message : String(e));
      return null;
    });
    return item.audio;
  }

  /** Plays in order; only the sentence playing and the next one are fetched, so the voice service is never flooded. */
  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const next = this.queue.shift()!;
        const audioP = this.fetchAudio(next);
        if (this.queue[0]) void this.fetchAudio(this.queue[0]);
        const blob = await audioP;
        if (!this.enabled) continue;
        next.onStart?.();
        if (!blob) continue;
        await new Promise<void>((resolve) => {
          this.url = URL.createObjectURL(blob);
          const a = new Audio(this.url);
          this.current = a;
          a.onended = () => resolve();
          a.onerror = () => resolve();
          a.onpause = () => resolve();
          a.play().catch(() => resolve());
        });
        this.release();
      }
    } finally {
      this.busy = false;
      this.settle();
    }
  }

  /** Resolves when every queued sentence has been spoken (or dropped). */
  whenIdle(): Promise<void> {
    if (!this.busy && !this.queue.length) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private settle() {
    if (this.busy || this.queue.length) return;
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }

  private release() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.current = null;
  }

  stop() {
    this.ctrl.abort();
    this.ctrl = new AbortController();
    this.queue = [];
    this.current?.pause();
    this.release();
    this.settle();
  }
}
