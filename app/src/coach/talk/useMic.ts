// The microphone of a talk with the coach, on the page: the hands-free mode (voice/voiceMode.ts) with the real microphone, the
// listening service and the coach's voice. What he says goes into the field (TalkBox.tsx), and from there it is sent.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { coachApi } from '../api';
import { LiveLine } from '../voice/line';
import { openMic } from '../voice/mic';
import { VoiceMode, type VoiceState } from '../voice/voiceMode';

export interface MicSetup {
  /** Resolves when the coach's voice has said everything. */
  voiceIdle: () => Promise<void>;
  /** Stops the coach's voice, and the rest of the answer that is still coming in. */
  voiceStop: () => void;
  /** Switched on or off: while it is on, the coach always answers aloud. */
  onSwitch?: (on: boolean) => void;
  onError: (words: string) => void;
}

/** The page puts another field in the place of the one that is gone, if it has one; else nobody could switch it off. */
const NO_FIELD_MS = 500;

/** Where his words go. */
export interface Field {
  /** What he is saying right now; it can still change. */
  live: (text: string) => void;
  /** What he said between two pauses. */
  piece: (text: string) => void;
}

export interface Mic {
  state: VoiceState;
  /** From the press that starts it until the one that ends it. */
  on: boolean;
  /** An element whose size follows how loud he is (a ring round the button). */
  ring: RefObject<HTMLSpanElement | null>;
  /** The one button: starts it; while the coach speaks, stops him and listens; else ends it. */
  press: () => void;
  end: () => void;
  /** What he is saying at this moment is written down to its end. */
  finish: () => Promise<void>;
  /** This field takes his words, until the function that comes back is called. */
  into: (field: Field) => () => void;
  // the talk tells what the coach does, whatever set it off
  coachStarted: () => void;
  coachSpeaking: () => void;
  coachDone: () => void;
}

export function useMic(setup: MicSetup): Mic {
  const [state, setState] = useState<VoiceState>('off');
  const ring = useRef<HTMLSpanElement>(null);
  const field = useRef<Field | null>(null);
  const live = useRef(setup);
  live.current = setup;
  const on = state !== 'off';

  const [mode] = useState(() => new VoiceMode({
    openMic,
    openLine: (rate, events) => new LiveLine(rate, coachApi.listenAt, events),
    voiceIdle: () => live.current.voiceIdle(),
    voiceStop: () => live.current.voiceStop(),
    onState: setState,
    onLevel: (level) => { if (ring.current) ring.current.style.transform = `scale(${(1 + Math.min(0.55, Math.sqrt(level) * 1.6)).toFixed(3)})`; },
    onLive: (text) => field.current?.live(text),
    onPiece: (text) => field.current?.piece(text),
    onError: (words) => live.current.onError(words),
  }));
  useEffect(() => { live.current.onSwitch?.(on); }, [on]);

  // the microphone is let go when the talk closes or the page is left
  useEffect(() => {
    const leave = () => mode.end();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [mode]);

  const into = useCallback((f: Field) => {
    field.current = f;
    return () => {
      if (field.current !== f) return;
      field.current = null;
      window.setTimeout(() => { if (!field.current) mode.end(); }, NO_FIELD_MS);
    };
  }, [mode]);

  return useMemo(() => ({
    state, on, ring, into,
    press: () => mode.press(), end: () => mode.end(), finish: () => mode.finish(),
    coachStarted: () => mode.coachStarted(), coachSpeaking: () => mode.coachSpeaking(), coachDone: () => void mode.coachDone(),
  }), [state, on, into, mode]);
}
