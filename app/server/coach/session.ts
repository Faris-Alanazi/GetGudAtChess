// A coaching session: the conversation, what the board shows, cost, and the incident log.
import type { Color } from '../../src/contracts/types';
import type { Style } from '../../src/coach/brain/talk';
import type { CoachAction, CoachEvent, CoachMode, SentenceDraw, SessionRow } from '../../src/coach/protocol';
import { chooseModel, type Sent, type Speaker } from './claude';
import type { MarkBook } from './drawing';
import { COL, readAll, save, type CoachSettings } from './data';
import { readSaid } from './said';

export type Emit = (e: CoachEvent) => void;

/** What the player's board shows, sent with each of their messages. */
export interface BoardState {
  fen: string;
  ply: number;                  // the game move the board is on (0 = start)
  inSideLine: boolean;
  sideLine?: string[];          // SAN moves of the player's side line, from the game position at `ply`
}

/** What the coach last put on the board. */
export interface ViewState {
  fen: string;
  ply?: number;
  /** His side of it, in a talk without a board. */
  color?: Color;
  line?: { startFen: string; basePly?: number; sans: string[]; fens: string[] };
}

export interface TranscriptLine {
  id: string;
  role: 'owner' | 'coach' | 'app';
  text: string;
  at: number;
  ply?: number;
  fen?: string;
  /** What the app drew for this sentence. */
  draw?: SentenceDraw;
  /** A position shown beside the words of an open talk; the text is its title. */
  position?: Extract<CoachAction, { type: 'position' }>;
}

/** What he has asked for in one position of a running game: his next move, or help with it. `known`: what was named there. */
export interface AskedHere { move: number; help: number; told?: boolean; known: string[] }

export interface CoachSessionRecord extends Speaker {
  id: string;
  gameId?: string;
  createdAt: number;
  updatedAt: number;
  /** What was sent to the model and what it answered. Only ever added to. */
  messages: Sent[];
  transcript: TranscriptLine[];
  costUsd: number;
  lastContextTokens: number;
  incidents: number;
  allowedSans: string[];
  knownFens: string[];
  view?: ViewState;
  board?: BoardState;
  ended?: boolean;
  summary?: string;
  /** What the talk is about. Left out in the oldest ones: a saved game. */
  mode?: CoachMode;
  /** The tone the coach was told last. */
  tone?: Style;
  /** Facts about moves from tool results (good, bad, threat), used to colour the drawings. */
  marks?: MarkBook;
  /** The player file as it was when the talk began. */
  playerFile?: string;
  /** An open talk: the game that was looked at last, the side he had in positions that came up, and his newest game so far. */
  about?: string;
  sides?: Record<string, Color>;
  latestGameAt?: number;
  /** A running game: its moves when he last wrote, and what he has asked for in each position. */
  live?: { moves: string[]; at: Record<string, AskedHere> };
  /** Sentences cut by the brevity limit (shown nowhere; for tuning the prompt). */
  droppedSentences?: number;
}

export interface Incident {
  id: string;
  sessionId: string;
  gameId?: string;
  at: number;
  kind: 'refused_action' | 'bad_tool_input' | 'withheld_sentence' | 'fallback_line' | 'refusal' | 'note_refused';
  tool?: string;
  attempted: string;
  reason: string;
}

export const SESSION_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

const live = new Map<string, CoachSessionRecord>();

export async function loadSession(id: string): Promise<CoachSessionRecord | undefined> {
  const hit = live.get(id);
  if (hit) return hit;
  const all = await readAll<CoachSessionRecord>(COL.sessions);
  const found = all.find((s) => s.id === id);
  if (found) live.set(id, found);
  return found;
}

export function newSession(id: string, gameId: string | undefined, model: string): CoachSessionRecord {
  const s: CoachSessionRecord = {
    id, gameId, createdAt: Date.now(), updatedAt: Date.now(), model,
    messages: [], transcript: [], costUsd: 0, lastContextTokens: 0, incidents: 0,
    allowedSans: [], knownFens: [],
  };
  live.set(id, s);
  return s;
}

/** The talk his message belongs to: the one that is there, or a new one. It stays what it began as; who answers, and how long he
 *  thinks, is what Settings say now. */
export async function sessionFor(id: string, mode: CoachMode, gameId: string | undefined, { chatModel: model, effort }: Pick<CoachSettings, 'chatModel' | 'effort'>): Promise<CoachSessionRecord> {
  const old = await loadSession(id);
  if (old && (old.mode ?? 'review') !== mode) throw new Error('This talk belongs to another page. Start a new one.');
  const s = old ?? newSession(id, gameId, model);
  s.mode = mode;
  s.ended = false;
  s.effort = effort;
  chooseModel(s, model);
  return s;
}

let lineCounter = 0;

/** One more line of the talk as he can read it. */
export function addLine(s: CoachSessionRecord, line: Omit<TranscriptLine, 'id' | 'at'>): TranscriptLine {
  const l: TranscriptLine = { id: `${line.role[0]}${Date.now()}-${(lineCounter++).toString(36)}`, at: Date.now(), ...line };
  s.transcript.push(l);
  return l;
}

/** What was said on the page since his last message, and his words. Sent again after the line broke, they stand there once. */
export function addHis(s: CoachSessionRecord, said: unknown, text: string, at: Pick<TranscriptLine, 'ply' | 'fen'>): void {
  for (const l of readSaid(said)) addLine(s, { role: l.who === 'you' ? 'owner' : 'coach', text: l.text });
  const last = s.transcript.at(-1);
  if (last?.role !== 'owner' || last.text !== text) addLine(s, { role: 'owner', text, ...at });
}

export async function saveSession(s: CoachSessionRecord): Promise<void> {
  s.updatedAt = Date.now();
  await save(COL.sessions, s);
}

let incidentCounter = 0;

export async function recordIncident(s: Pick<CoachSessionRecord, 'id' | 'gameId' | 'incidents'>, i: Omit<Incident, 'id' | 'sessionId' | 'gameId' | 'at'>): Promise<Incident> {
  const inc: Incident = {
    id: `${Date.now()}-${(incidentCounter++).toString(36)}`,
    sessionId: s.id,
    gameId: s.gameId,
    at: Date.now(),
    ...i,
    attempted: i.attempted.slice(0, 2000),
  };
  s.incidents += 1;
  await save(COL.incidents, inc);
  return inc;
}

/** The same, and the page hears of it. */
export async function report(s: CoachSessionRecord, emit: Emit, i: Parameters<typeof recordIncident>[1]): Promise<void> {
  const inc = await recordIncident(s, i);
  emit({ type: 'incident', kind: inc.kind, reason: inc.reason, count: s.incidents });
}

/** Every session, newest first (the live copies win over the saved ones). */
export async function listSessions(): Promise<CoachSessionRecord[]> {
  const saved = await readAll<CoachSessionRecord>(COL.sessions);
  const byId = new Map(saved.map((s) => [s.id, s]));
  for (const [id, s] of live) byId.set(id, s);
  return [...byId.values()].filter((s) => s.transcript.length > 0).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** The same for the list on the Coach page. A talk without a summary is known by what he said first, not by how the coach began. */
export const sessionRows = async (): Promise<SessionRow[]> => (await listSessions()).map((s) => {
  const first = (role: 'owner' | 'coach') => s.transcript.find((t) => t.role === role)?.text;
  const his = first('owner');
  return {
    id: s.id, mode: s.mode ?? 'review', gameId: s.gameId, createdAt: s.createdAt, updatedAt: s.updatedAt,
    costUsd: s.costUsd, incidents: s.incidents, lines: s.transcript.length,
    firstLine: his ? `You: ${his}` : first('coach'), summary: s.summary, ended: !!s.ended,
  };
});

export async function listIncidents(): Promise<Incident[]> {
  const list = await readAll<Incident>(COL.incidents);
  return list.sort((a, b) => b.at - a.at);
}
