// The coach beside a whole game that is being played (ui/play), as one talk. While the game goes on he can be asked at any
// time; when a move is a mistake he stops the game: the question on the board, his tries, and what goes wrong with his move,
// step by step. The better move stays his to find: it is shown only when he asks for it in a position where that is the
// question. Every line of the talk has a number of its own, from the first move to the last.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Color } from '../../contracts/types';
import type { WhyStep } from '../../core/why';
import type { Look } from '../../why/why';
import { countedFrom, momentNow, playing, stopAt, type Lesson, type LessonWords, type SayItem } from '../brain/lesson';
import type { LessonMoment } from '../brain/moments';
import { askView, problemOnly, stepView, type AskView } from './board';
import { useRunner, type Runner } from './useRunner';

export interface Stop {
  moment: LessonMoment;
  /** The steps of the reason that are told; empty until the answer is out. */
  steps: WhyStep[];
  /** The step on the board. */
  at: number;
  showStep: (i: number) => void;
  /** What the board shows meanwhile; null: the game as it stands, with his move played. */
  view: AskView | null;
}

export interface GameCoach extends Omit<Runner, 'restart'> {
  /** The game is stopped at a move of his; null while it goes on. */
  stop: Stop | null;
  /** He stops the game. */
  halt: (m: LessonMoment) => void;
  /** It goes on: the page of the talk is empty again, but for this line. */
  resume: (line?: string, tone?: SayItem['tone']) => void;
}

/** What is told about a move: what goes wrong, without the better move, unless that move was the question itself. */
export function toldSteps(m: LessonMoment): WhyStep[] {
  if (m.ask === 'move') return m.why.steps;
  const told = problemOnly(m.why.steps);
  return told.length ? told : m.why.steps;
}

/** His better move is looked for in the game itself: he takes his move back. Only a move he names, and the piece of a hint, stand on the board of the stop. */
function betterView(l: Lesson): AskView | null {
  const v = l.demo || l.busy || l.runs[l.i].hint ? askView(l) : null;
  return v && { ...v, movable: 'none' };
}

/** `first`: how it begins: stopped at this move (a paused game that is opened again), or with this line of the coach. */
export function useGameCoach(me: Color, first: () => { m: LessonMoment } | { line: string }, look: Look, words: () => LessonWords): GameCoach {
  const { restart, ...run } = useRunner(() => { const x = first(); return 'm' in x ? stopAt(x.m, words()) : playing(me, x.line); }, look, words);
  const [picked, setPicked] = useState<{ m: LessonMoment; i: number } | null>(null);
  const live = useRef({ words });
  useEffect(() => { live.current = { words }; });

  const { now, lesson: l } = run;
  const page = useCallback((x: Lesson) => restart(countedFrom(now.current.last ?? 0, x)), [restart, now]);
  const halt = useCallback((m: LessonMoment) => page(stopAt(m, live.current.words())), [page]);
  const resume = useCallback((line?: string, tone?: SayItem['tone']) => page(playing(me, line, tone)), [page, me]);

  const m = momentNow(l);
  let stop: Stop | null = null;
  if (m) {
    const steps = l.stage === 'why' ? toldSteps(m) : [];
    // the damage first: the last step on the board after his move, or his own missed move
    const at = picked?.m === m && steps[picked.i] ? picked.i : m.ask === 'move' ? 0 : Math.max(0, steps.length - 1);
    stop = {
      moment: m, steps, at, showStep: (i) => setPicked({ m, i }),
      view: steps[at] ? stepView(m, steps[at]) : m.ask === 'move' ? betterView(l) : askView(l),
    };
  }
  return { ...run, stop, halt, resume };
}
