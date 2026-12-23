// "Show best move" and "Show threat": two switches that draw the engine's best move (green) and the current threat
// (red) as arrows on the boards of finished games and free positions. Never on the practice pages, never during a
// live game. How a page uses them: see useHintArrows.ts.
export { THREAT, nullMoveFen, threatFen, threatIsReal } from './threat';
export type { ThreatNumbers } from './threat';
export { bestHintFor, gameFenAt, onGameLine, samePosition, savedMove } from './best';
export type { BestHint, GameBoard, GameMove, SavedMove } from './best';
export { HINT_BRUSH, hintArrows, hintStatus, hintsWaiting, planHints, threatMove, withHints } from './plan';
export type { HintPlan, ThreatPlan } from './plan';
export { HINT_NOTES, createHintsStore, useHints } from './store';
export type { HintKind, HintsState, NoteStore } from './store';
export { HINT_ENGINE, HintEngine, hintEngine } from './engine';
export type { HintEngineOptions, HintPool } from './engine';
export { HINT_KEYS, hintKeyFor, useHintKeys } from './keys';
export type { KeyPress } from './keys';
export { useHintArrows } from './useHintArrows';
export type { HintArrows, HintBoard } from './useHintArrows';
export { HintToggles } from './HintToggles';
export { HINT_LABEL, hintTitle } from './words';
