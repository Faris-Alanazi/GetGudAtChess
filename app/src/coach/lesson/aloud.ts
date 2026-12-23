// The coach speaks. Two voices can do it: one that is installed on this computer (free, and nothing leaves the computer: a voice
// that would send the text to a server is never used), and the one chosen in Settings (ElevenLabs, with his own key). Off
// until he switches it on.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Speaker } from '../api';
import { notationToWords } from '../protocol';
import { chosenVoice, useCoachStatus } from '../status';

/** A line of the coach the way it is said: "After ...Qxf2+ you" becomes "After queen takes on f2, check you". */
export const spoken = (line: string): string => notationToWords(line.replace(/\.{3}(?=[KQRBNOa-h])/g, ''));

type InstalledVoice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'>;
/** An English voice of this computer: the one it uses itself, else the first; null when there is none. */
export function pickVoice<V extends InstalledVoice>(voices: readonly V[]): V | null {
  const own = voices.filter((v) => v.localService && /^en\b/i.test(v.lang));
  return own.find((v) => v.default) ?? own.find((v) => /^en-(us|gb)/i.test(v.lang)) ?? own[0] ?? null;
}

const speech = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/** The computer's own voice, with the same handles as the `Speaker` of api.ts. */
class OwnSpeaker {
  voice: SpeechSynthesisVoice | null = null;
  /** What is still to be said. Kept here, or the browser forgets a line half-way and never says that it is done. */
  private left = new Set<SpeechSynthesisUtterance>();
  private waiters: (() => void)[] = [];

  say(text: string, onStart?: () => void) {
    const s = speech();
    if (!s || !this.voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this.voice;
    u.lang = this.voice.lang;
    const done = () => { if (this.left.delete(u)) this.settle(); };
    u.onstart = () => { if (this.left.has(u)) onStart?.(); };
    u.onend = done;
    u.onerror = done;
    this.left.add(u);
    s.speak(u);
  }
  whenIdle(): Promise<void> {
    return this.left.size ? new Promise((resolve) => { this.waiters.push(resolve); }) : Promise.resolve();
  }
  stop() {
    this.left.clear();
    speech()?.cancel();
    this.settle();
  }
  private settle() {
    if (this.left.size) return;
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }
}

export interface Aloud {
  /** There is a voice to speak with. */
  can: boolean;
  /** Says these lines one after another, and stops what it was saying. Does nothing while it is switched off. */
  say: (lines: readonly string[], started?: (i: number) => void) => void;
  /** One more line, after those before it (an answer that comes in bit by bit). False: it is not said, now or later. */
  add: (line: string, started?: () => void) => boolean;
  hush: () => void;
  /** He stopped the coach: the rest of this answer is not said either, until `fresh`. */
  hold: () => void;
  fresh: () => void;
  /** Resolves when all is said. */
  idle: () => Promise<void>;
}

/** `chosen`: with the voice chosen in Settings, when there is one; else, and always without `chosen`, the computer's own. */
export function useAloud(on: boolean, chosen = false): Aloud {
  const status = useCoachStatus((s) => s.status);
  const loadStatus = useCoachStatus((s) => s.load);
  useEffect(() => { if (chosen) void loadStatus(); }, [chosen, loadStatus]);
  const voiceId = chosen ? chosenVoice(status) : undefined;

  const [own] = useState(() => new OwnSpeaker());
  const [bought] = useState(() => new Speaker());
  const [hasOwn, setHasOwn] = useState(false);
  useEffect(() => {
    const s = speech();
    if (!s) return;
    // the list of voices comes a little after the page
    const read = () => { own.voice = pickVoice(s.getVoices()); setHasOwn(!!own.voice); };
    read();
    s.addEventListener('voiceschanged', read);
    return () => s.removeEventListener('voiceschanged', read);
  }, [own]);

  const can = !!voiceId || hasOwn;
  const now = useRef({ on, voiceId, can });
  now.current = { on, voiceId, can };
  bought.voiceId = voiceId;

  const hush = useCallback(() => { own.stop(); bought.stop(); }, [own, bought]);
  const fresh = useCallback(() => { bought.held = false; }, [bought]);
  const hold = useCallback(() => { hush(); bought.held = true; }, [hush, bought]);
  const add = useCallback((line: string, started?: () => void): boolean => {
    const { on: talking, voiceId: id, can: able } = now.current;
    if (!talking || !able || bought.held) return false;
    (id ? bought : own).say(spoken(line), started);
    return true;
  }, [own, bought]);
  const say = useCallback((lines: readonly string[], started?: (i: number) => void) => {
    if (!now.current.on) return;
    hush();
    fresh();
    lines.forEach((l, i) => add(l, () => started?.(i)));
  }, [hush, fresh, add]);
  const idle = useCallback(async () => { await own.whenIdle(); await bought.whenIdle(); }, [own, bought]);

  // switched off, or he leaves the page: quiet at once
  useEffect(() => { if (!on) hush(); }, [on, hush]);
  useEffect(() => hold, [hold]);
  // StrictMode mounts twice: the second time the voice may speak again
  useEffect(() => { fresh(); }, [fresh]);
  return useMemo(() => ({ can, say, add, hush, hold, fresh, idle }), [can, say, add, hush, hold, fresh, idle]);
}
