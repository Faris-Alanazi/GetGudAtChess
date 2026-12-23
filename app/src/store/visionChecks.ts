// The engine's second opinion on board vision (server/vision/*): look 2 (what is in danger) is only asked on a
// move where the rule and the engine agree. The dev server checks every analysed game once in the background;
// a game being played is checked on the spot.
import { useEffect, useState } from 'react';
import type { VisionCheckFile } from '../contracts/types';
import { VISION_VERSION } from '../core/vision';
import { useApp } from './useApp';

export interface VisionJobStatus {
  running: boolean;
  total: number;
  done: number;
  drillsTotal: number;
  drillsDone: number;
  /** "Safe or not?" rounds that are ready, and positions the engine still has to look at for them. */
  safeReady?: number;
  safeWaiting?: number;
  /** Won games that got away and still wait for the engine's second look (the page "Win it"). */
  winsWaiting?: number;
  version: number;
  error?: string;
}

export type DangerStatus = 'ok' | 'check' | 'differs' | 'pending';

export async function visionStatus(): Promise<VisionJobStatus | null> {
  try {
    const r = await fetch('/api/vision/status');
    return r.ok ? ((await r.json()) as VisionJobStatus) : null;
  } catch {
    return null;
  }
}

/** Asks the background job to look now instead of at its next round (it does one round at a time). */
export async function askForScan(): Promise<void> {
  try {
    await fetch('/api/vision/scan', { method: 'POST' });
  } catch {
    /* the job looks by itself every few minutes anyway */
  }
}

/**
 * Ask the background job to look now? Once per count of waiting positions per visit: a position whose check keeps
 * failing stays waiting, and asking each time the job rests again would start the engines over and over.
 * `askedFor`: the count the page last asked for (null before it asked).
 */
export function shouldAskForScan(s: { waiting: number; jobIdle: boolean; askedFor: number | null }): boolean {
  return s.waiting > 0 && s.jobIdle && s.waiting !== s.askedFor;
}

/** The engine's check of look 2 for moves that are not in a saved game. Anything that fails counts as "differs". */
export async function verifyMoves(moves: { fenBefore: string; uci: string }[]): Promise<Exclude<DangerStatus, 'pending'>[]> {
  const none = moves.map(() => 'differs' as const);
  if (!moves.length) return [];
  try {
    const r = await fetch('/api/vision/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moves }),
    });
    if (!r.ok) return none;
    const body = (await r.json()) as { results?: Exclude<DangerStatus, 'pending'>[] };
    return Array.isArray(body.results) && body.results.length === moves.length ? body.results : none;
  } catch {
    return none;
  }
}

const sets = new WeakMap<VisionCheckFile, { ok: Set<number>; checks: Set<number> }>();
function setsOf(c: VisionCheckFile) {
  let s = sets.get(c);
  if (!s) {
    s = { ok: new Set(c.ok), checks: new Set(c.checks) };
    sets.set(c, s);
  }
  return s;
}

/** Where a move of a saved game stands: agreed, a check, not agreed, or not checked yet. */
export function dangerStatus(checks: Record<string, VisionCheckFile>, gameId: string, ply: number): DangerStatus {
  const c = checks[gameId];
  if (!c || c.version !== VISION_VERSION) return 'pending';
  const s = setsOf(c);
  return s.ok.has(ply) ? 'ok' : s.checks.has(ply) ? 'check' : 'differs';
}

/** While mounted: follows the background job and reloads the checks as games are done. */
export function useVisionChecks(): VisionJobStatus | null {
  const refresh = useApp((s) => s.refreshVisionChecks);
  const [status, setStatus] = useState<VisionJobStatus | null>(null);
  useEffect(() => {
    let stop = false;
    let last = -1;
    const tick = async () => {
      const s = await visionStatus();
      if (stop) return;
      setStatus(s);
      const progress = s ? s.done + s.drillsDone : -1;
      if (s && progress !== last) {
        last = progress;
        await refresh();
      }
    };
    void tick();
    const t = window.setInterval(() => void tick(), 15_000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [refresh]);
  return status;
}

/** For the practice picker: is look 2 agreed on this move, and if not, why (in words). */
export function dangerOkFrom(checks: Record<string, VisionCheckFile>): (gameId: string, ply: number) => { ok: boolean; skip?: string } {
  return (gameId, ply) => {
    const s = dangerStatus(checks, gameId, ply);
    return s === 'ok' ? { ok: true } : { ok: false, skip: dangerSkipWords(s) ?? undefined };
  };
}

/** Why look 2 is not asked on a move, in words (null when it is asked). */
export function dangerSkipWords(s: DangerStatus): string | null {
  if (s === 'ok') return null;
  if (s === 'check') return 'This move gives check, so look 2 is not asked here: the king must be answered first.';
  if (s === 'pending') return 'Look 2 is not asked here yet: the engine has not checked this game.';
  return 'Look 2 is not asked here: the engine sees more going on in this position than the trades alone.';
}
