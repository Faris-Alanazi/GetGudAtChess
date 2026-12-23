// The notation trainer's saved answers. One record per session in 'notation_sessions', written again after every
// answer, so a refresh or a closed tab loses nothing. It is read again each time the page opens.
import { create } from 'zustand';
import { db } from '../store/db';
import type { NotationAnswer, NotationSession } from './types';

export const NOTATION_SESSIONS = 'notation_sessions';

interface NotationStore {
  /** Every answer ever given, this session's too, oldest first. */
  history: NotationAnswer[];
  /** This session's answers. */
  session: NotationAnswer[];
  sessionId: string;
  sessionAt: number;
  loaded: boolean;
  error?: string;
  load(): Promise<void>;
  begin(now?: number): void;
  answer(a: NotationAnswer): Promise<void>;
  /** Saves the session and starts a new one. */
  finish(now?: number): Promise<void>;
}

export const useNotation = create<NotationStore>()((set, get) => ({
  history: [],
  session: [],
  sessionId: `nt-${Date.now()}`,
  sessionAt: Date.now(),
  loaded: false,
  async load() {
    try {
      const sessions = await db.getAll<NotationSession>(NOTATION_SESSIONS);
      const { sessionId, session } = get();
      const saved = sessions.filter((s) => s.id !== sessionId).flatMap((s) => s.answers ?? []);
      set({ history: [...saved, ...session].sort((a, b) => a.at - b.at), loaded: true, error: undefined });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
    }
  },
  begin(now = Date.now()) {
    set({ session: [], sessionId: `nt-${now}`, sessionAt: now });
  },
  async answer(a) {
    set({ session: [...get().session, a], history: [...get().history, a] });
    const { sessionId, sessionAt, session } = get();
    try {
      await db.put<NotationSession>(NOTATION_SESSIONS, { id: sessionId, at: sessionAt, answers: session });
      set({ error: undefined });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },
  async finish(now = Date.now()) {
    get().begin(now);
  },
}));
