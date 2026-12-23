// He talks to the coach in a lesson, or while he plays a game with him: typed, or hands-free after a press on the microphone. The
// page's side of lessonTalk.ts: the coach's AI on the app's own server, the voice, the microphone, and what the coach draws on
// the board while he says it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../store/useApp';
import type { Look } from '../../why/why';
import { coachApi } from '../api';
import type { LessonWords } from '../brain/lesson';
import type { PageButton } from '../brain/hear/respond';
import type { Style } from '../brain/talk';
import type { PlayContext } from '../protocol';
import { hasEars, hasMind, useCoachStatus, useMind } from '../status';
import { newTalkId, type Drawing } from '../talk/chat';
import { useMic, type Mic } from '../talk/useMic';
import { useAloud, type Aloud } from './aloud';
import { LessonTalk, placeOf, type Busy, type PageNow } from './lessonTalk';
import type { Runner } from './useRunner';

export interface TalkSetup {
  run: Pick<Runner, 'lesson' | 'now' | 'act' | 'answer' | 'showMe' | 'pause' | 'goOn'>;
  words: () => LessonWords;
  look: Look;
  /** What the talk is about: a saved game, or the one that is being played. */
  about: () => { gameId: string } | { play: PlayContext } | null;
  /** The page as it stands. */
  page: () => PageNow;
  /** He asked for what one of its buttons does. */
  press: (b: PageButton) => void;
  setStyle: (s: Style) => void;
  /** Plays a line out on the board. */
  show: (fen: string, moves: string[]) => void;
  /** Puts one of these positions on the board, when it is not there yet. */
  see: (fens: string[]) => void;
}

export interface LessonTalking {
  say: (text: string) => void;
  /** The board shows no reason for the better move: the coach's AI, when there is one, says what it sees there. */
  reason: () => void;
  /** What the coach is busy with. */
  busy: Busy;
  /** Why he could not be asked, or why the microphone does not work. */
  problem: string | null;
  /** Null: this computer cannot turn speech into text (no ElevenLabs key). */
  mic: Mic | null;
  aloud: Aloud;
  /** The coach says these lines. `goesOn`: they belong to what he is saying now; else he stops that. */
  speak: (lines: readonly string[], goesOn: boolean) => void;
  drawing: Drawing[];
}

/** The words appear on the page first; then the microphone is told that the coach is through. */
const SETTLE_MS = 150;

export function useTalk(setup: TalkSetup): LessonTalking {
  const live = useRef(setup);
  live.current = setup;
  const settings = useApp((s) => s.settings);
  const status = useCoachStatus((s) => s.status);
  const loadStatus = useCoachStatus((s) => s.load);
  useEffect(() => { void loadStatus(); }, [loadStatus]);
  const { mind } = useMind();
  const asks = useRef(false);
  asks.current = !!mind;

  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<{ place: string; list: Drawing[] }>({ place: '', list: [] });
  const [session] = useState(newTalkId);
  // what he asks about the game he is playing, when nothing is stopped, is a talk of its own
  const [gameSession] = useState(newTalkId);

  // ----- voice and microphone -----
  const [micOn, setMicOn] = useState(false);
  const aloud = useAloud(!!settings.coachAloud || micOn, settings.coachVoice === 'chosen');
  const mic = useMic({ voiceIdle: aloud.idle, voiceStop: aloud.hold, onSwitch: setMicOn, onError: setProblem });
  const speak = useCallback((lines: readonly string[], goesOn: boolean) => {
    if (!lines.length) return;
    mic.coachStarted();
    if (goesOn) for (const l of lines) aloud.add(l, mic.coachSpeaking);
    else aloud.say(lines, mic.coachSpeaking);
    mic.coachDone();
  }, [aloud, mic]);

  // ----- the talk -----
  const hands = useRef({ mic, aloud });
  hands.current = { mic, aloud };
  const [talk] = useState(() => new LessonTalk({
    now: () => live.current.run.now.current,
    act: (e) => live.current.run.act(e),
    answer: (uci) => live.current.run.answer(uci, 'words'),
    showMe: () => live.current.run.showMe(),
    pause: () => live.current.run.pause(),
    goOn: () => live.current.run.goOn(),
    words: () => live.current.words(),
    page: () => live.current.page(),
    press: (b) => live.current.press(b),
    setStyle: (s) => live.current.setStyle(s),
    look: (fen, o) => live.current.look(fen, o),
    show: (fen, moves) => live.current.show(fen, moves),
    draw: (d) => {
      live.current.see(d.fens);
      const place = placeOf(live.current.run.now.current);
      setDrawing((x) => ({ place, list: x.place === place ? [...x.list, d] : [d] }));
    },
    hasKey: () => hasMind(useCoachStatus.getState().status),
    effort: () => useCoachStatus.getState().status?.effort,
    ai: () => {
      const about = asks.current && live.current.about();
      if (!about) return null;
      return (message, lesson, onEvent, signal, said) => coachApi.chat(lesson ? { sessionId: session, mode: 'lesson', message, ...about, lesson }
        : { sessionId: gameSession, mode: 'play', message, ...about, style: live.current.words().talk.style, said }, (e) => {
        if (e.type === 'usage') {
          const s = useCoachStatus.getState();
          if (s.status) s.set({ ...s.status, spentTodayUsd: e.usage.todayUsd });
        }
        onEvent(e);
      }, signal);
    },
    onBusy: setBusy,
    onProblem: (text) => setProblem(text && `${text} Until then I go by my own rules.`),
    onQuiet: (n) => { window.setTimeout(() => { for (let k = 0; k < n; k++) hands.current.mic.coachDone(); }, SETTLE_MS); },
  }));
  useEffect(() => { talk.begin(); return () => talk.end(); }, [talk]);
  const { says } = setup.run.lesson;
  useEffect(() => talk.hear(says), [talk, says]);

  const say = useCallback((text: string) => {
    if (!text.trim()) return;
    // while he talks, the coach is quiet
    hands.current.aloud.hush();
    hands.current.aloud.fresh();
    hands.current.mic.coachStarted();
    setDrawing({ place: '', list: [] });
    talk.say(text);
  }, [talk]);
  const reason = useCallback(() => talk.reason(), [talk]);

  // what was drawn belongs to what was being talked about
  const place = placeOf(setup.run.lesson);
  return useMemo(() => ({
    say, reason, busy, problem, mic: hasEars(status) ? mic : null, aloud, speak, drawing: drawing.place === place ? drawing.list : [],
  }), [say, reason, busy, problem, status, mic, aloud, speak, drawing, place]);
}
