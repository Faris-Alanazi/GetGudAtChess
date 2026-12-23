// The coach's ready answers (coach/brain/progress.ts) for his saved games, with the same numbers as the Progress page.
import { useEffect, useMemo } from 'react';
import { readyAnswers, type ReadyAnswer } from '../../coach/brain/progress';
import { useRush } from '../../rush/store';
import { useApp } from '../../store/useApp';
import { useTrainerStore } from '../../trainer/store';
import { useParts } from './useParts';

const NONE: readonly ReadyAnswer[] = [];

/** Empty until his games are counted and his trainings are read. */
export function useReadyAnswers(): readonly ReadyAnswer[] {
  const counted = useParts();
  const settings = useApp((s) => s.settings);
  const looks = useApp((s) => s.visionAttempts);
  const runs = useRush((s) => s.runs);
  const answers = useTrainerStore((s) => s.answers);
  const runsLoaded = useRush((s) => s.loaded);
  const answersLoaded = useTrainerStore((s) => s.loaded);
  useEffect(() => {
    void useRush.getState().load();
    void useTrainerStore.getState().load();
  }, []);
  return useMemo(() => {
    if (!counted || !runsLoaded || !answersLoaded) return NONE;
    const { games, analyses, now, book } = counted;
    return readyAnswers({ games, analyses, settings, now, book, runs, answers, looks });
  }, [counted, settings, looks, runs, answers, runsLoaded, answersLoaded]);
}
