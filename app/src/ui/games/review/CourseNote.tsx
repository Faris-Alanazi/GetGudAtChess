// Where he left one of his own openings in this game, and what his course plays there (course/inGame.ts). At the start
// of the game it is one line that leads to that move; on the move itself it says the course's move and why, shows it on
// the board, and opens that place in the course. Nothing when the other side left first: then he did nothing wrong.
import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Play } from 'lucide-react';
import type { Color, ParsedGame } from '../../../contracts/types';
import { OPENINGS, START_FEN, leftCourse, moveLabel, useCourse, type LeftCourse } from '../../../course';
import { shelf } from '../../../course/shelf';
import { PANEL_SMALL } from '../../frame/SidePanel';

/** For the openings on his shelf only: the two he plays and those he has begun. */
export function useLeftCourse(parsed: ParsedGame | null, side: Color): LeftCourse | null {
  const progress = useCourse((s) => s.progress);
  const loaded = useCourse((s) => s.loaded);
  const load = useCourse((s) => s.load);
  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);
  return useMemo(() => {
    if (!parsed || !loaded || (parsed.startFen ?? START_FEN) !== START_FEN) return null;
    return leftCourse(parsed.moves.map((m) => m.san), side, shelf(OPENINGS, progress));
  }, [parsed, loaded, progress, side]);
}

/** "3…c5" for Black, "4.Nc3" for White. */
const named = (left: LeftCourse, san: string) => `${moveLabel(left.ply).replace('...', '…')}${san}`;

/** At the start of the game. */
export function CourseLine({ left, onGo }: { left: LeftCourse; onGo: () => void }) {
  return (
    <button type="button" onClick={onGo} data-course-line className="mt-1.5 flex w-full items-start gap-2 text-left text-sm text-muted hover:text-ink">
      <BookOpen size={15} className="mt-0.5 shrink-0" aria-hidden />
      <span>You left your course ({left.opening.title}) with <b className="text-ink">{named(left, left.san)}</b>. It plays <b className="text-ink">{left.course.san}</b>.</span>
    </button>
  );
}

/** On the move with which he left it. */
export function CourseNote({ left, onShow }: { left: LeftCourse; onShow: () => void }) {
  return (
    <div className="mt-2 rounded-lg border border-line bg-raised/50 px-3 py-2" data-course-note>
      <p className="flex items-start gap-2 text-[15px]">
        <BookOpen size={16} className="mt-1 shrink-0 text-muted" aria-hidden />
        <span>Your course plays <b>{named(left, left.course.san)}</b> here. <span className="text-muted">{left.course.idea}</span></span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={PANEL_SMALL} onClick={onShow}><Play size={13} aria-hidden /> Show it</button>
        <Link to={left.link} className={PANEL_SMALL}>Open it in the course</Link>
      </div>
    </div>
  );
}
