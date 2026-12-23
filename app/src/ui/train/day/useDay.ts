// Today's 30 minutes for the pages: how far he is, the parts, and what comes next. It finds out which trainings have
// something for him now (a lost game without a lesson, lines of his openings, a won game that got away; questions and a
// rush there always are) and leaves the counting to trainer/day.ts.
import { useEffect, useMemo } from 'react';
import { useLessons } from '../../../coach/brain/store';
import { useNextLesson } from '../../../coach/useNextLesson';
import { OPENINGS } from '../../../course/lines';
import { shelf } from '../../../course/shelf';
import { useCourse } from '../../../course/store';
import { stepNow } from '../../../course/today';
import { dayNow, emptyDay, lastSeven, planDay, trainDay, type DayPart } from '../../../trainer/day';
import { useDays } from '../../../trainer/days';
import { useTrainerStore } from '../../../trainer/store';
import { nextTask } from '../../../trainer/winit';
import { useWins } from '../../../trainer/wins';
import { barOf, countWords, goWords, nextWords, partLink, thenWords, type BarPart } from './words';

export interface Day {
  /** Something it needs is still being read. */
  loading: boolean;
  /** The bar: every part with its minutes, what is done and what is next. */
  parts: BarPart[];
  /** "12 of 30 minutes" */
  count: string;
  /** What comes next (`left`: how long it takes, in ms) and its address; null: nothing. */
  next: { part: DayPart; left: number; to: string } | null;
  /** How long a part may still go on from here (ms); one that is over is not in it. */
  left: Partial<Record<DayPart, number>>;
  /** The 30 minutes are full: the day counts. */
  done: boolean;
  /** The last seven days, today last. */
  week: { day: string; done: boolean }[];
  /** The words of the gold button on the Train page, and at the end of a part (`from`); null: nothing comes next. */
  go: string | null;
  goAfter(from?: DayPart): string | null;
  /** One line on what comes next. */
  then: string;
  /** The address of any part. */
  link(part: DayPart): string;
}

/** Reads everything the day is made of. Every training asks for it when it opens (DayLine), so the gold button at its end is there at once. */
export function readDay(): void {
  void useDays.getState().load();
  if (!useCourse.getState().loaded) void useCourse.getState().load();
  void useLessons.getState().load();
  // with the days that were done before a day was 30 minutes, and how his won games went
  void useTrainerStore.getState().load();
}

export function useDay(): Day {
  const { days, loaded } = useDays();
  const id = dayNow(days, Date.now());
  const doses = useTrainerStore((s) => s.doses);
  const progress = useCourse((s) => s.progress);
  const courseLoaded = useCourse((s) => s.loaded);
  useEffect(readDay, []);
  const lesson = useNextLesson();
  const wins = useWins();

  const openings = useMemo(
    () => !!stepNow(shelf(OPENINGS, progress).map((opening) => ({ opening, ids: opening.lines.map((l) => l.id) })), progress, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new day: lines may have become due
    [progress, id],
  );
  const win = useMemo(() => !!nextTask(wins.tasks, wins.results, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wins.tasks, wins.results, id]);
  const today = days[id] ?? emptyDay(id);
  const plan = planDay(today, { coach: !!lesson.next, mix: true, openings, win, rush: true });
  const old = useMemo(() => new Set(doses.map((d) => trainDay(d.at))), [doses]);
  const link = (part: DayPart) => partLink(part, lesson.next?.game.id);
  return {
    loading: !loaded || !courseLoaded || lesson.loading || wins.loading,
    parts: barOf(plan),
    count: countWords(today.ms),
    next: plan.next && { part: plan.next.part, left: plan.next.left, to: link(plan.next.part) },
    left: plan.left,
    done: plan.full,
    week: lastSeven(days, old, id).map((d) => (d.day === id ? { ...d, done: plan.full } : d)),
    go: goWords(plan, today.ms),
    goAfter: (from) => nextWords(plan, from),
    then: thenWords(plan),
    link,
  };
}
