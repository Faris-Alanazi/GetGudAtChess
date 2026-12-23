import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store/useApp';
import { nextLesson, type NextLesson } from './brain/next';
import { useLessons } from './brain/store';

/** The game the coach would go through with him now. `loading`: the lessons he has had are still being read. */
export function useNextLesson(): { next: NextLesson | null; loading: boolean } {
  const games = useApp((s) => s.games);
  const analyses = useApp((s) => s.analyses);
  const lessons = useLessons((s) => s.lessons);
  const loaded = useLessons((s) => s.loaded);
  const load = useLessons((s) => s.load);
  const [now] = useState(Date.now);
  useEffect(() => { void load(); }, [load]);
  const next = useMemo(() => nextLesson(games, analyses, lessons, now), [games, analyses, lessons, now]);
  return { next, loading: !loaded };
}
