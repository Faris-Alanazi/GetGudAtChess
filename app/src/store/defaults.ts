import type { Settings } from '../contracts/types';
import { goalsOf } from '../eval/goal';

/** The settings of a fresh copy: no name and no goals. The welcome steps and the Settings page fill them in. */
export function defaultSettings(): Settings {
  return {
    id: 'settings',
    username: '',
    goals: {},
    boardTheme: 'green',
    pieceSet: 'classic',
    soundSet: 'walnut',
    ownSounds: true,
    showCoordinates: true,
    showLegalMoves: true,
    animationMs: 200,
    analysisWorkers: 0,
    analyseOnThisDevice: true,
  };
}

/**
 * The settings to work with: the saved ones over the defaults. Settings from before 22 December 2026 have one goal for
 * blitz and rapid together: it moves over to a goal for each (`moved`: save it once). The old fields stay in the file as
 * they were, so nothing is lost if an older version opens it.
 */
export function openSettings(saved: Partial<Settings> | undefined): { settings: Settings; moved: boolean } {
  const goals = goalsOf(saved ?? {});
  return {
    settings: { ...defaultSettings(), ...saved, goals, id: 'settings' },
    moved: !!saved && !saved.goals && Object.keys(goals).length > 0,
  };
}
