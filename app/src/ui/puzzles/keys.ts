// The keys of a session, so a whole one can be done without the mouse: Enter or the space bar presses the gold button,
// 1 and 2 say Safe and Not safe, H is the hint, A the answer, Esc clears the taps. The listener is the kit's (ui/kit/keys.ts).
import { isGoldKey } from '../kit/keys';
import type { Act, Play } from './play';

/** What a key does with the item on the board: press the gold button, do something, or nothing. */
export function keyOf(key: string, p: Play, helps: boolean): 'gold' | Act | null {
  if (isGoldKey(key)) return 'gold';
  if (p.kind === 'look') return key === 'Escape' && p.round.phase === 'ask' ? { type: 'clear' } : null;
  const k = key.toLowerCase();
  if (p.kind === 'puzzle') return !helps || p.phase !== 'solve' ? null : k === 'h' ? { type: 'hint' } : k === 'a' ? { type: 'show' } : null;
  if (p.phase === 'ask') return k === '1' ? { type: 'say', safe: true } : k === '2' ? { type: 'say', safe: false } : null;
  return p.phase === 'reply' && k === 'a' ? { type: 'show' } : null;
}
