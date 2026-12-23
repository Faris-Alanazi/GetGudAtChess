// The microphone of a talk with the coach. One press and he talks; when he stops, his words go in as if he had typed them;
// the coach answers aloud, and when he has finished, it listens again, until the next press (callController.ts does the
// steps). It never listens while the coach speaks, so the coach never hears himself.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { coachApi } from '../api';
import { CallController, type CallState } from '../callController';
import { openMic } from '../micInput';

export interface MicSetup {
  /** What he said. */
  onWords: (text: string) => void;
  /** Resolves when the coach's voice has said everything. */
  voiceIdle: () => Promise<void>;
  /** Stops the coach's voice, and the rest of the answer that is still coming in. */
  voiceStop: () => void;
  /** Switched on or off: while it is on, the coach always answers aloud. */
  onSwitch?: (on: boolean) => void;
  onError: (message: string) => void;
}

export interface Mic {
  state: CallState;
  /** From the press that starts it until the one that ends it. */
  on: boolean;
  /** An element whose size follows how loud he is (a ring round the button). */
  ring: RefObject<HTMLSpanElement | null>;
  /** The one button: starts it; while the coach speaks, stops him and listens; else ends it. */
  press: () => void;
  end: () => void;
  // the talk tells what the coach does, whatever set it off
  coachStarted: () => void;
  coachSpeaking: () => void;
  coachDone: (ok: boolean) => void;
}

const isOn = (s: CallState): boolean => s !== 'off' && s !== 'ended';

export function useMic(setup: MicSetup): Mic {
  const [state, setState] = useState<CallState>('off');
  const ring = useRef<HTMLSpanElement>(null);
  const call = useRef<CallController | null>(null);
  const live = useRef(setup);
  live.current = setup;

  const loud = (level: number) => { if (ring.current) ring.current.style.transform = `scale(${(1 + Math.min(0.55, Math.sqrt(level) * 1.6)).toFixed(3)})`; };

  const end = useCallback(() => call.current?.end(), []);
  const start = useCallback(() => {
    const c = new CallController({
      openMic: (onLevel) => openMic(onLevel),
      transcribe: (audio) => coachApi.stt(audio),
      ask: (text) => live.current.onWords(text),
      speakerIdle: () => live.current.voiceIdle(),
      stopSpeaking: () => live.current.voiceStop(),
      onState: (s) => {
        if (s !== 'listening') loud(0);
        // something went wrong and it stopped listening: nothing to resume here, the next press starts it again
        if (s === 'paused') { window.setTimeout(() => c.end(), 0); return; }
        setState(s);
        if (s === 'ended') {
          if (call.current === c) call.current = null;
          live.current.onSwitch?.(false);
        }
      },
      onLevel: loud,
      onError: (m) => live.current.onError(m),
    });
    call.current = c;
    live.current.onSwitch?.(true);
    void c.start();
  }, []);

  const press = useCallback(() => {
    const c = call.current;
    if (!c?.active) start();
    else if (c.state === 'speaking') c.interrupt();
    else c.end();
  }, [start]);

  // the microphone is let go when the talk closes or the page is left
  useEffect(() => {
    const leave = () => call.current?.end();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);

  return useMemo(() => ({
    state, on: isOn(state), ring, press, end,
    coachStarted: () => call.current?.coachStarted(),
    coachSpeaking: () => call.current?.coachSpeaking(),
    coachDone: (ok: boolean) => void call.current?.coachDone(ok),
  }), [state, press, end]);
}
