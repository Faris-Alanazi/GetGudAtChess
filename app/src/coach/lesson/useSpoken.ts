// The coach's lines, read aloud when he wants that: every line once, in a lesson and beside a game.
import { useEffect, useRef } from 'react';
import type { LessonTalking } from './useTalk';

/**
 * `flow`: while it stays the same, a new line goes on with what the coach is saying; else he stops that and begins anew.
 * `on`: reading aloud was switched on; then he hears it at once: the last line, or all of them (`whole`).
 */
export function useSpoken(talk: Pick<LessonTalking, 'speak' | 'aloud'>, on: boolean, lines: readonly { key: string; text: string }[], flow: string, whole = false): void {
  const heard = useRef(new Set<string>());
  const spokenAt = useRef('');
  const newest = lines.map((l) => l.key).join('|');
  useEffect(() => {
    const fresh = lines.filter((l) => !heard.current.has(l.key));
    for (const l of fresh) heard.current.add(l.key);
    talk.speak(fresh.map((l) => l.text), spokenAt.current === flow);
    if (fresh.length) spokenAt.current = flow;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);
  useEffect(() => {
    if (on && talk.aloud.can) talk.speak((whole ? lines : lines.slice(-1)).map((l) => l.text), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, talk.aloud.can]);
}
