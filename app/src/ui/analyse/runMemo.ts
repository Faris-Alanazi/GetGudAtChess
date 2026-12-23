// The small note that lets an analysis run carry on after a page refresh: what the run was asked to do.

import type { EngineChoice } from '../../engine/presets';
import { STRENGTHS } from '../../engine/presets';

export interface StartOptions {
  /** Only these games (the automatic check passes the new ones; the welcome steps pass the first batch). */
  only?: string[];
  /** Started by the app, not by the player: fewer engines, and the player's own Start always wins. */
  background?: boolean;
  /** The engine and strength of the whole run (the settings' choice when left out). */
  choice?: EngineChoice;
  /** Re-check: analysed games whose stamp is not the chosen one are analysed again. */
  recheck?: boolean;
}

/** The note for a run: "1" for a plain run of everything that waits, otherwise JSON. */
export function writeRunMemo(run: StartOptions): string {
  if (!run.only && !run.choice && !run.recheck) return '1';
  const note: Record<string, unknown> = {};
  if (run.only) { note.bg = !!run.background; note.ids = run.only; }
  if (run.choice) note.ch = run.choice;
  if (run.recheck) note.re = true;
  return JSON.stringify(note);
}

function readChoice(v: unknown): EngineChoice | undefined {
  const c = v as { engine?: unknown; strength?: unknown; lines?: unknown } | null;
  if (!c || (c.engine !== 'lite' && c.engine !== 'full') || !STRENGTHS.includes(c.strength as EngineChoice['strength'])) return undefined;
  const out: EngineChoice = { engine: c.engine, strength: c.strength as EngineChoice['strength'] };
  if (c.lines === 5) out.lines = 5;
  return out;
}

/** The run a note stands for, or null when there is no note (or it cannot be read). */
export function readRunMemo(note: string | null): StartOptions | null {
  if (note === '1') return {};
  if (!note) return null;
  try {
    const p = JSON.parse(note) as { bg?: unknown; ids?: unknown; ch?: unknown; re?: unknown } | null;
    if (!p || typeof p !== 'object') return null;
    const hasIds = typeof p.bg === 'boolean' && Array.isArray(p.ids);
    if (!hasIds && !('ch' in p) && !('re' in p)) return null;
    const out: StartOptions = {};
    if (hasIds) {
      out.background = p.bg as boolean;
      out.only = (p.ids as unknown[]).filter((x): x is string => typeof x === 'string');
    }
    const choice = readChoice(p.ch);
    if (choice) out.choice = choice;
    if (p.re === true) out.recheck = true;
    return out;
  } catch {
    return null;
  }
}
