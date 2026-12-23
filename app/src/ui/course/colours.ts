// One colour, one meaning, on every page, so the eye learns them. The study board's tools draw the
// same as on the review page: green is the engine's best move, red what they aim at. The course adds blue, its own
// moves and plans, and gold, the reply you point at in its list.
import type { Brush } from '../board/Board';
import type { CourseDraw } from '../../course/types';

/** The course's own moves and plans. */
export const COURSE_BRUSH: Brush = 'blue';
/** The reply you point at in the list. */
export const POINT_BRUSH: Brush = 'yellow';

/**
 * The colour on screen of a mark of the course's data. The data keeps its tone names ('green' there means "the
 * course's own arrow", 'red' "what they aim at"); green on the board is kept for the engine.
 */
export function brushOf(tone: CourseDraw['tone']): Brush {
  return tone === 'green' || tone === 'blue' ? COURSE_BRUSH : tone;
}
