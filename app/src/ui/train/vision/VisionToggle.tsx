// Whether the "Board vision" switch of a game is on: then the board shows what the move just played changed, in the
// colours of the questions (marks.ts changeShapes): red for Threat?, blue for Chance?, a "!" for a piece that lost its
// protector. Remembered on this computer. The switch itself is on the Play page (ui/play/PlayPage.tsx).
import { create } from 'zustand';

const KEY = 'cc-vision-overlay';

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export const useVisionOverlay = create<{ on: boolean; set(on: boolean): void }>()((set) => ({
  on: saved(),
  set(on) {
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* remembered only when the browser allows it */ }
    set({ on });
  },
}));
