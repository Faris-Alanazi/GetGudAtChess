// The small settings row of the notation trainer, remembered in the browser.
import type { SideChoice } from '../../../notation/moves';

export interface NotationSettings {
  side: SideChoice;
  position: 'real' | 'empty';
  show: 'stay' | 'flash';
}

const KEY = 'cc-notation-settings';
export const DEFAULT_SETTINGS: NotationSettings = { side: 'white', position: 'real', show: 'stay' };

export function loadSettings(): NotationSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<NotationSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: NotationSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* only remembered when the browser allows it */ }
}
