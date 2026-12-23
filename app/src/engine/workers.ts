import type { EngineKind } from './files';

/** Measured 19 Dec 2026: one full Stockfish 19 engine (one thread) takes about 340 MB, Lite about 135 MB. */
export const FULL_ENGINE_MB = 340;
/** At most this share of the memory the browser reports goes to full engines. */
const MEMORY_SHARE = 0.35;
/** The browser reports at most 8 (GB); with 8 or more, 12 full engines (about 4 GB) is the cap. */
const FULL_CAP_AT_8GB = 12;
/** Memory unknown (not Chrome): stay careful. */
const FULL_CAP_UNKNOWN = 4;

/**
 * How many one-thread engines a run uses. `setting` 0 = automatic: every core but one (one stays free
 * for the page and the hint arrows). Full engines are also capped by memory.
 */
export function engineCount(o: { engine: EngineKind; setting: number; cores: number; deviceMemory?: number }): number {
  const coreCap = Math.max(1, o.cores - 1);
  let cap = coreCap;
  if (o.engine === 'full') {
    const memCap = o.deviceMemory === undefined
      ? FULL_CAP_UNKNOWN
      : o.deviceMemory >= 8 ? FULL_CAP_AT_8GB : Math.floor((o.deviceMemory * 1024 * MEMORY_SHARE) / FULL_ENGINE_MB);
    cap = Math.max(1, Math.min(coreCap, memCap));
  }
  return o.setting > 0 ? Math.max(1, Math.min(o.setting, cap)) : cap;
}

/** The same, reading the cores and memory from the browser. */
export function engineCountHere(engine: EngineKind, setting: number): number {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  return engineCount({ engine, setting, cores: nav?.hardwareConcurrency || 2, deviceMemory: nav?.deviceMemory });
}

/** The numbers offered for "Engines at once" (besides Automatic), everywhere: up to every core but one. A saved number
 *  that is not in the list (an older choice) is kept in it, so the control still shows it. */
export const ENGINE_COUNTS = [1, 2, 4, 6, 8, 12, 15];
export function engineCountChoices(cores: number, current?: number): number[] {
  const top = Math.max(1, cores - 1);
  const list = ENGINE_COUNTS.filter((n) => n <= top);
  if (current && current > 0 && !list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}
