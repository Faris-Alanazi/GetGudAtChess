// Reads the user's saved data (games, analyses) and keeps the coach's own records,
// all as JSON files in app/local-data/ through the file store's safe write.
import path from 'node:path';
import type { Effort } from '../../src/coach/protocol';
import type { Drill, GameAnalysis, GameRecord, Settings } from '../../src/contracts/types';
import { readCollection, recordExists, removeRecord, writeRecord } from '../fileStore';
import { getAppRoot } from './env';
import { CHAT_MODELS, EFFORTS, TALK_MODEL, bestEffort, currentEffort, currentModel } from './models';

export const COL = {
  sessions: 'coach_sessions',
  incidents: 'coach_incidents',
  notes: 'coach_notes',
  usage: 'coach_usage',
  settings: 'coach_settings',
  exam: 'coach_exam',
} as const;

let cache: { at: number; games: GameRecord[]; analyses: Record<string, GameAnalysis> } | null = null;
let dataDirOverride: string | null = null;

/** Tests point the coach at a scratch folder so the user's data is never touched. */
export function setDataDir(dir: string | null): void {
  dataDirOverride = dir;
  cache = null;
}

export function dataRoot(): string {
  return dataDirOverride ?? path.join(getAppRoot(), 'local-data');
}

export function readAll<T>(c: string): Promise<T[]> {
  return readCollection<T>(dataRoot(), c);
}

export function save<T extends { id: string }>(c: string, record: T): Promise<void> {
  return writeRecord(dataRoot(), c, record);
}

/** True when the record is saved right now (the player may have deleted it a moment ago). */
export function exists(c: string, id: string): Promise<boolean> {
  return recordExists(dataRoot(), c, id);
}

export function remove(c: string, id: string): Promise<void> {
  return removeRecord(dataRoot(), c, id);
}

/** Games and analyses, re-read at most every 15 seconds. */
export async function gamesAndAnalyses(): Promise<{ games: GameRecord[]; analyses: Record<string, GameAnalysis> }> {
  if (cache && Date.now() - cache.at < 15_000) return cache;
  const [games, list] = await Promise.all([readAll<GameRecord>('games'), readAll<GameAnalysis>('analyses')]);
  const analyses: Record<string, GameAnalysis> = {};
  for (const a of list) analyses[a.gameId ?? a.id] = a;
  cache = { at: Date.now(), games, analyses };
  return cache;
}

export function forgetCache(): void {
  cache = null;
}

export async function appSettings(): Promise<Partial<Settings>> {
  const kv = await readAll<{ id: string }>('kv');
  return (kv.find((r) => r.id === 'settings') as Partial<Settings> | undefined) ?? {};
}

export async function drills(): Promise<Drill[]> {
  return readAll<Drill>('drills');
}

// ---------- coach settings ----------

export interface CoachSettings {
  id: 'coach';
  chatModel: string;
  effort: Effort;
  voiceId?: string;
  voiceName?: string;
  dailyCapUsd: number;
}

export const DEFAULT_COACH_SETTINGS: CoachSettings = {
  id: 'coach',
  chatModel: TALK_MODEL,
  effort: bestEffort(TALK_MODEL),
  dailyCapUsd: 2,
};

export async function coachSettings(): Promise<CoachSettings> {
  const list = await readAll<Partial<CoachSettings> & { id: string; summaryModel?: string; wrapUpModel?: string; speak?: boolean }>(COL.settings);
  // an older file also has a model for summaries, one for wrap-ups, and a switch for the voice (now one of the app's settings)
  const { summaryModel: _s, wrapUpModel: _w, speak: _v, ...saved } = list.find((r) => r.id === 'coach') ?? { id: 'coach' };
  const chatModel = currentModel(saved.chatModel);
  return { ...DEFAULT_COACH_SETTINGS, ...saved, id: 'coach', chatModel, effort: currentEffort(saved.effort, chatModel) };
}

/** What he picked on the Settings page, as far as it makes sense. Another model begins at the level that is best for it. */
export function withChoices(cur: CoachSettings, body: Record<string, unknown>): CoachSettings {
  const next: CoachSettings = { ...cur };
  if (typeof body.chatModel === 'string' && CHAT_MODELS.includes(body.chatModel) && body.chatModel !== cur.chatModel) {
    next.chatModel = body.chatModel;
    next.effort = bestEffort(body.chatModel);
  }
  next.effort = EFFORTS.find((e) => e === body.effort) ?? next.effort;
  if (typeof body.voiceId === 'string' && /^[A-Za-z0-9]{8,40}$/.test(body.voiceId)) next.voiceId = body.voiceId;
  if (typeof body.voiceName === 'string') next.voiceName = body.voiceName.slice(0, 60);
  if (typeof body.dailyCapUsd === 'number' && body.dailyCapUsd >= 0.1 && body.dailyCapUsd <= 50) next.dailyCapUsd = Math.round(body.dailyCapUsd * 100) / 100;
  return next;
}

// ---------- daily spend ----------

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface UsageDay { id: string; costUsd: number; requests: number }

let spendChain: Promise<unknown> = Promise.resolve();

export async function spentToday(): Promise<number> {
  const list = await readAll<UsageDay>(COL.usage);
  return list.find((r) => r.id === today())?.costUsd ?? 0;
}

/** Adds to today's spend. Serialised so two replies never lose each other's cost. */
export function addSpend(usd: number): Promise<void> {
  const run = async () => {
    const id = today();
    const list = await readAll<UsageDay>(COL.usage);
    const cur = list.find((r) => r.id === id) ?? { id, costUsd: 0, requests: 0 };
    await save(COL.usage, { ...cur, costUsd: cur.costUsd + usd, requests: cur.requests + 1 });
  };
  const p = spendChain.then(run, run);
  spendChain = p.catch(() => undefined);
  return p;
}

export class CapError extends Error {
  constructor(spent: number, cap: number) {
    super(
      `The coach has reached today's spending limit ($${cap.toFixed(2)}; spent $${spent.toFixed(2)}). ` +
      'It will be available again tomorrow, or you can raise the limit in Settings.',
    );
  }
}

export async function checkCap(): Promise<void> {
  const [spent, s] = await Promise.all([spentToday(), coachSettings()]);
  if (spent >= s.dailyCapUsd) throw new CapError(spent, s.dailyCapUsd);
}
