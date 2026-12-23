import type { EngineKind } from './files';
import { GRADING_LINES, STRENGTHS, type GradingLines, type Strength } from './presets';

export interface EngineSettings {
  engine: EngineKind;
  strength: Strength;
  /** The lines the grading compares (engine/presets.ts GradingLines). */
  gradingLines: GradingLines;
  /** Analysis board: lines shown, 1 to 5. */
  boardLines: number;
  /** Analysis board: thinking time in seconds; 0 = until stopped. */
  boardSeconds: number;
}

export const BOARD_TIMES = [1, 3, 10, 30, 0];
/**
 * The grading lines when he has not chosen: 3 (top 2 moves, 3 on key moves), the better value in a test on real
 * games. 5 lines at the same search size changed 20% of the marks (a 25% bigger search: 9%), and where the two
 * disagreed a 4 times deeper search sided with 3 lines 32 times and with 5 lines 20 times.
 */
export const DEFAULT_GRADING_LINES: GradingLines = 3;
export const DEFAULT_ENGINE_SETTINGS: EngineSettings = { engine: 'lite', strength: 'standard', gradingLines: DEFAULT_GRADING_LINES, boardLines: 3, boardSeconds: 0 };

/** Settings from a saved record: what is missing or wrong takes the default. */
export function readEngineSettings(raw: Partial<Record<keyof EngineSettings, unknown>> | undefined): EngineSettings {
  const d = DEFAULT_ENGINE_SETTINGS;
  const r = raw ?? {};
  const lines = Number(r.boardLines);
  return {
    engine: r.engine === 'lite' || r.engine === 'full' ? r.engine : d.engine,
    strength: STRENGTHS.includes(r.strength as Strength) ? (r.strength as Strength) : d.strength,
    gradingLines: GRADING_LINES.includes(Number(r.gradingLines) as GradingLines) ? (Number(r.gradingLines) as GradingLines) : d.gradingLines,
    boardLines: Number.isInteger(lines) && lines >= 1 && lines <= 5 ? lines : d.boardLines,
    boardSeconds: BOARD_TIMES.includes(Number(r.boardSeconds)) && r.boardSeconds !== undefined ? Number(r.boardSeconds) : d.boardSeconds,
  };
}
