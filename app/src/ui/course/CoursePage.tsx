// The openings: /train/openings (the library: Library.tsx), /train/openings?day=1 (their part of today's 30 minutes:
// DayOpenings.tsx) and /train/openings/:id (one opening: OpeningPage.tsx). The :id is an opening, one of its lines (that
// line is chosen; ?at=5 puts five of its moves on the board), or the link of a lesson of the old course (its opening).
import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { OLD_LESSONS, lineById, openingById, openingOf } from '../../course/lines';
import { useCourse } from '../../course/store';
import type { OpeningDef } from '../../course/types';
import { EmptyState, Page } from '../kit';
import { isDayLink } from '../train/day';
import { DayOpenings } from './DayOpenings';
import { Library } from './Library';
import { OpeningPage } from './OpeningPage';

export default function CoursePage() {
  const { lineId: id } = useParams();
  const ofDay = isDayLink(useLocation().search);
  const loaded = useCourse((s) => s.loaded);
  const load = useCourse((s) => s.load);
  useEffect(() => { if (!loaded) void load(); }, [loaded, load]);

  if (!id) return !loaded ? null : ofDay ? <DayOpenings /> : <Library />;
  const target = resolve(id);
  if (!target) {
    return (
      <Page title="Openings" back={{ to: '/train/openings', label: 'All openings' }}>
        <EmptyState
          icon={BookOpen}
          title="This opening is not in the course"
          text="The link may be old."
          action={<Link to="/train/openings" className="text-accent hover:underline">Back to all openings</Link>}
        />
      </Page>
    );
  }
  if (!loaded) return null; // his progress is read in a moment; the page opens on what to do next
  return <OpeningPage key={`${target.opening.id}/${target.line ?? ''}`} opening={target.opening} startLine={target.line} />;
}

/** The opening (and the line) a link leads to. */
function resolve(id: string): { opening: OpeningDef; line?: string } | null {
  const o = openingById(id);
  if (o) return { opening: o };
  const l = lineById(id);
  if (l) return { opening: openingOf(l), line: l.id };
  const old = OLD_LESSONS[id];
  return old ? { opening: openingById(old)! } : null;
}
