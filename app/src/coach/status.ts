// What the coach can do here: is there a Claude key (he understands everything), an ElevenLabs key (he hears and has the voice
// that was chosen), does he speak, today's costs. Read once from the app's own server and shared by every page, so a page
// knows it before it draws; read again when Settings changed something or a talk has cost something.
import { create } from 'zustand';
import { useApp } from '../store/useApp';
import { coachApi } from './api';
import type { CoachStatus } from './protocol';

interface StatusStore {
  /** Undefined while it is read; null when the server did not answer: then the coach works by his rules, as without a key. */
  status: CoachStatus | null | undefined;
  load(): Promise<void>;
  /** A newer one is known (Settings, a saved switch). */
  set(s: CoachStatus): void;
}

let reading: Promise<void> | null = null;

export const useCoachStatus = create<StatusStore>()((set, get) => ({
  status: undefined,
  load() {
    reading ??= coachApi.status()
      .then((s) => set({ status: s }), () => { if (get().status === undefined) set({ status: null }); })
      .finally(() => { reading = null; });
    return reading;
  },
  set(s) { set({ status: s }); },
}));

/** He understands free words: there is a Claude key. */
export const hasMind = (s: CoachStatus | null | undefined): boolean => !!s?.anthropicKey;
/**
 * He understands free words: there is a Claude key, and he may use it (Settings has the switch). Undefined while that is still
 * read. `off`: there is a key, but it is switched off.
 */
export function useMind(): { mind: boolean | undefined; off: boolean } {
  const status = useCoachStatus((s) => s.status);
  const wanted = useApp((s) => s.settings.coachAi !== false);
  return { mind: status === undefined ? undefined : hasMind(status) && wanted, off: hasMind(status) && !wanted };
}
/** He can hear: speech becomes text through ElevenLabs. */
export const hasEars = (s: CoachStatus | null | undefined): boolean => !!s?.elevenLabsKey;
/** The voice that was chosen in Settings, when it can be used. */
export const chosenVoice = (s: CoachStatus | null | undefined): string | undefined => (s?.elevenLabsKey ? s.voiceId : undefined);
