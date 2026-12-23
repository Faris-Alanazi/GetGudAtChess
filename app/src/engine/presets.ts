import { ENGINE } from '../contracts/config';
import type { EngineKind } from './files';

/** Game Review strength. Standard is the budget every saved result was checked with. */
export type Strength = 'fast' | 'standard' | 'deep' | 'maximum';
export const STRENGTHS: Strength[] = ['fast', 'standard', 'deep', 'maximum'];
export const STRENGTH_LABEL: Record<Strength, string> = { fast: 'Fast', standard: 'Standard', deep: 'Deep', maximum: 'Maximum' };

/** Node budgets (not time), so a result never depends on the computer's speed. */
const STANDARD = { pass1Nodes: 250_000, pass2Nodes: 1_000_000 };
const FACTOR: Record<Strength, number> = { fast: 0.25, standard: 1, deep: 4, maximum: 16 };

/**
 * The lines the grading compares, a setting:
 * 3 = the top 2 moves in the first look and 3 in the deep look (the grading before that); 5 = the top 5 in both looks.
 * The node budgets stay the same, so the time hardly changes.
 */
export type GradingLines = 3 | 5;
export const GRADING_LINES: GradingLines[] = [3, 5];
const LINES: Record<GradingLines, { pass1Lines: number; pass2Lines: number }> = {
  3: { pass1Lines: 2, pass2Lines: 3 },
  5: { pass1Lines: 5, pass2Lines: 5 },
};

export interface Budgets { pass1Nodes: number; pass1Lines: number; pass2Nodes: number; pass2Lines: number }

export function budgetsFor(strength: Strength, lines: GradingLines = 3): Budgets {
  const f = FACTOR[strength];
  const l = LINES[lines] ?? LINES[3];
  return { pass1Nodes: STANDARD.pass1Nodes * f, pass1Lines: l.pass1Lines, pass2Nodes: STANDARD.pass2Nodes * f, pass2Lines: l.pass2Lines };
}

/** An engine, a strength and the grading lines (3 when left out). */
export interface EngineChoice { engine: EngineKind; strength: Strength; lines?: GradingLines }

/** The grading version: the last part of today's stamp (v2). A different one makes every game wait. */
export const CURRENT_GRADING: string = gradingOf(ENGINE.budgetVersion) ?? 'v2';

const nodesTag = (n: number) => (n >= 1_000_000 && n % 1_000_000 === 0 ? `${n / 1_000_000}m` : `${n / 1000}k`);

/** The stamp saved with an analysis. Lite at Standard gives today's 'sf19-lite-250k-1m-v2'; 5 grading lines add '-l5'. */
export function stampFor(c: EngineChoice, grading: string = CURRENT_GRADING): string {
  const b = budgetsFor(c.strength);
  return `sf19-${c.engine}-${nodesTag(b.pass1Nodes)}-${nodesTag(b.pass2Nodes)}${c.lines === 5 ? '-l5' : ''}-${grading}`;
}

const STAMP = /^sf19-(lite|full)-([\d.]+[km])-([\d.]+[km])(?:-l(5))?-(v\d+)$/;

/** The engine, strength, grading lines (only when 5) and grading of a stamp; null for one it cannot read. */
export function parseStamp(stamp: string): (EngineChoice & { grading: string }) | null {
  const m = STAMP.exec(stamp);
  if (!m) return null;
  const engine = m[1] as EngineKind;
  const strength = STRENGTHS.find((s) => {
    const b = budgetsFor(s);
    return nodesTag(b.pass1Nodes) === m[2] && nodesTag(b.pass2Nodes) === m[3];
  });
  if (!strength) return null;
  return m[4] === '5' ? { engine, strength, lines: 5, grading: m[5] } : { engine, strength, grading: m[5] };
}

/** A stamp without its grading lines ('-l5'): the engine and the search size, which set the time. */
export const searchStamp = (stamp: string): string => stamp.replace(/-l5(?=-v\d+$)/, '');

export function gradingOf(stamp: string): string | null {
  const m = /-(v\d+)$/.exec(stamp);
  return m ? m[1] : null;
}
