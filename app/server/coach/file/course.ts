// The Openings page in the player file: their openings with how far they are in each, and what the page tells them to learn next.
// The same shelf, the same counts and the same sentences as the page (src/course, ui/course/words.ts).
import { OPENINGS } from '../../../src/course/lines';
import { openingMap, pickOpening, type Known } from '../../../src/course/map';
import { openingInWords } from '../../../src/course/names';
import { begun, nextStep, shelf } from '../../../src/course/shelf';
import { summarise } from '../../../src/course/trainer';
import type { CourseProgress, OpeningDef } from '../../../src/course/types';
import { adviceWords, sideName, stepWords } from '../../../src/ui/course/words';
import type { Saved } from '../findGames';
import type { FilePart } from './parts';

export interface CourseSaved extends Saved { progress: Record<string, CourseProgress | undefined> }

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const linesOf = (o: OpeningDef) => o.lines.map((l) => l.id);

/** One of their openings: how many lines they know, and what comes next. */
export function openingLine(o: OpeningDef, { progress, now }: Pick<CourseSaved, 'progress' | 'now'>): string {
  const { learned, lines } = summarise(o.lines, progress, now);
  const next = stepWords(o, nextStep(o, linesOf(o), progress, now), begun(o, progress)).text;
  return `${o.title} with ${sideName(o.side)}: ${learned} of ${lines} lines learned, ${lower(next)}.`;
}

/** "What people play against you": what it advises. Null: nothing stands out. */
export function advice({ games, progress, now }: CourseSaved): string | null {
  const know = (o: OpeningDef): Known => (summarise(o.lines, progress, now).learned === o.lines.length ? 'all' : o.main || begun(o, progress) ? 'some' : 'none');
  const pick = pickOpening((['white', 'black'] as const).map((side) => openingMap(games, side, OPENINGS, now)), know);
  if (!pick) return null;
  const name = openingInWords(pick.opening.title);
  return `${pick.known === 'some' ? `Go on learning ${name}.` : `Learn ${name} next.`} ${adviceWords(pick)}`;
}

export function coursePart(d: CourseSaved): FilePart {
  const any = d.games.length > 0 || Object.keys(d.progress).length > 0;
  const next = any ? advice(d) : null;
  return {
    title: 'The openings course',
    lines: !any ? [] : [...shelf(OPENINGS, d.progress).map((o) => openingLine(o, d)), ...(next ? [`What people play against them. Their page says: "${next}"`] : [])],
  };
}
