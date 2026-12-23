// A lesson that runs: its newest state, his answers checked by the engine, and the pauses in between. The lesson about a
// game (useLesson.ts) and a game he plays with the coach (useGameCoach.ts) both run on it. An answer of the engine is
// thrown away when he has gone on in the meantime.
import { useCallback, useEffect, useRef, useState } from 'react';
import { playSound } from '../../ui/board/sounds';
import type { Look } from '../../why/why';
import { judgeAnswer, judgeFear, judgePlan, solution } from '../brain/judge';
import { momentNow, step, triesUsed, type Lesson, type LessonEvent, type LessonWords } from '../brain/lesson';
import { NODES } from '../brain/looks';

/** A wrong try stays on the board this long, then the question comes back by itself. */
export const BACK_MS = 3800;
/** After the last wrong try the coach shows the answer himself, a moment later. */
export const SHOW_MS = 2200;

export interface Runner {
  lesson: Lesson;
  act: (e: LessonEvent) => void;
  /** A move on the board, or an arrow: his answer to "Show me" and to the question. by 'words': he said it. */
  answer: (uci: string, by?: 'words') => void;
  /** "Show me": the coach plays the answer. */
  showMe: () => void;
  /** Nothing moves by itself while he talks, and afterwards it may again. */
  pause: () => void;
  goOn: () => void;
  /** Goes on with another lesson, or with the same one in other words. */
  restart: (l: Lesson) => void;
  /** The newest state, for what happens later. */
  now: { readonly current: Lesson };
}

export function useRunner(first: () => Lesson, look: Look, words: () => LessonWords, stepped?: (was: Lesson, next: Lesson, e: LessonEvent) => void): Runner {
  const [lesson, setLesson] = useState(first);
  const now = useRef(lesson);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const later = (ms: number, then: () => void) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(then, ms); };

  function act(e: LessonEvent) {
    const was = now.current;
    const next = step(was, e, words());
    if (next === was) return;
    window.clearTimeout(timer.current);
    now.current = next;
    setLesson(next);
    // the same two signs as in the puzzles; a good move that is not the one says nothing
    if (e.type === 'tried' && e.found && e.found.how !== 'near') playSound(e.found.how === 'yes' ? 'solved' : 'missed');
    stepped?.(was, next, e);
    // he has named the next move with his answer: it is looked at now, without asking for it
    if (next.ahead) void answer(next.ahead, 'ahead');
  }

  /** What happens by itself after a wrong try: the question comes back, and after the last one the coach shows the answer. */
  function goOn() {
    const l = now.current;
    if (l.busy || l.stage !== 'find' || !l.demo) return;
    if (triesUsed(l)) later(SHOW_MS, () => void showMe());
    else later(BACK_MS, () => act({ type: 'again' }));
  }

  /** He is still at the question that was sent to the engine. */
  const stillThere = (l: Lesson): boolean => now.current.busy && now.current.moments === l.moments && now.current.i === l.i && now.current.stage === l.stage;

  async function showMe() {
    const l = now.current;
    const m = momentNow(l);
    if (!m || l.stage !== 'find' || l.busy) return;
    const answer = await solution(m, look, NODES).catch(() => null);
    if (now.current.moments === l.moments && now.current.i === l.i && now.current.stage === 'find') act({ type: 'showMe', answer });
  }

  async function answer(uci: string, by?: 'words' | 'ahead') {
    const l = now.current;
    const m = momentNow(l);
    if (!m || l.busy || l.demo || (l.stage !== 'show' && l.stage !== 'find')) return;
    act({ type: 'checking', uci, ...(by ? { by } : {}) });
    try {
      if (l.stage === 'show') {
        const verdict = l.runs[l.i].mind === 'fear' ? await judgeFear(m, uci, look, NODES) : await judgePlan(m, uci, look, NODES);
        if (stillThere(l)) act({ type: 'shown', verdict });
        return;
      }
      const found = await judgeAnswer(m, uci, look, NODES);
      if (!stillThere(l)) return;
      act({ type: 'tried', found });
      goOn();
    } catch {
      if (stillThere(l)) act({ type: 'failed' });
    }
  }

  // the newest of each, behind names that never change
  const live = useRef({ act, answer, showMe, goOn });
  live.current = { act, answer, showMe, goOn };
  return {
    lesson, now,
    act: useCallback((e: LessonEvent) => live.current.act(e), []),
    answer: useCallback((uci: string, by?: 'words') => void live.current.answer(uci, by), []),
    showMe: useCallback(() => void live.current.showMe(), []),
    pause: useCallback(() => window.clearTimeout(timer.current), []),
    goOn: useCallback(() => live.current.goOn(), []),
    restart: useCallback((l: Lesson) => { window.clearTimeout(timer.current); now.current = l; setLesson(l); }, []),
  };
}
