// The last line of each kind the coach said, kept in the browser: he never says the same one twice in a row, in a lesson
// or beside a game.
import type { Memory } from '../brain/talk';

const SAID = 'cc-coach-said';

export const saidMemory: Memory = {
  read() {
    try { return JSON.parse(localStorage.getItem(SAID) ?? '{}') as Record<string, string>; } catch { return {}; }
  },
  write(m) {
    try { localStorage.setItem(SAID, JSON.stringify(m)); } catch { /* a line may come twice, that is all */ }
  },
};
