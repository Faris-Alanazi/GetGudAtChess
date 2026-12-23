// "Learn from your last loss": the one game the coach (the one of rules, no key) would go through with him now, with its
// button, on the Coach page. Which game: brain/next.ts.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import { useApp } from '../store/useApp';
import { formatDate, SPEED_WORD } from '../ui/games/GamesList';
import { Button, Card, cx } from '../ui/kit';
import { howItWent, lessonTitle } from './brain/next';
import { lessonLink } from './lesson/address';
import { useNextLesson } from './useNextLesson';

export const WITH_THE_COACH = 'Go through it with the coach';

/** `none`: what stands here when there is no such game. */
export function LessonCard({ none }: { none: ReactNode }) {
  const { next, loading } = useNextLesson();
  const analysis = useApp((s) => (next ? s.analyses[next.game.id] : undefined));
  if (!next) return loading ? null : <>{none}</>;
  const { game, moments } = next;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      {/* while the past lessons are still being read the card has its size already */}
      <div className={cx('min-w-0 flex-1 basis-72', loading ? 'invisible' : 'cc-fade-in')} data-next-lesson={loading ? undefined : game.id}>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><GraduationCap size={20} className="shrink-0 text-muted" aria-hidden /> {lessonTitle(next)}</h2>
        <p className="mt-1 text-sm text-muted tabular">
          {SPEED_WORD[game.speed]}, {formatDate(game.playedAt)}. {howItWent(game, analysis)}. {moments === 1 ? 'One moment' : `${moments} moments`} to look at.
        </p>
      </div>
      <Link to={lessonLink(game.id)} className={cx('shrink-0', loading && 'invisible')}>
        <Button variant="primary">{WITH_THE_COACH}</Button>
      </Link>
    </Card>
  );
}
