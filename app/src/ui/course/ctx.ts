// What the four tabs of an opening's page share: the opening, its tree and lines, his progress, and where he is.
import type { Book } from '../../core/openings';
import type { LineGroup } from '../../course/groups';
import type { OpeningStats } from '../../course/stats';
import type { OpeningsStep } from '../../course/today';
import type { CourseNode, OpeningTree } from '../../course/tree';
import type { CourseProgress, OpeningDef } from '../../course/types';

export type Tab = 'plan' | 'learn' | 'traps' | 'practice';
export const TAB_NAME: Record<Tab, string> = { plan: 'Plan', learn: 'Learn', traps: 'Traps', practice: 'Practice' };

/** The openings as a part of today's 30 minutes (DayOpenings.tsx): one line after the other, over all his openings. */
export interface DayRun {
  /** Whole minutes this part still has; 0: the line he is on is the last one. */
  left: number;
  /** The line to go on with after this one; null: nothing else waits today. */
  after: (lineId: string) => OpeningsStep | null;
  go: (step: OpeningsStep) => void;
}

export interface Ctx {
  /** Set while it runs as a part of today's 30 minutes. */
  day?: DayRun;
  opening: OpeningDef;
  tree: OpeningTree;
  /** The tabs this opening has (one without a plan or traps yet leaves those out), the one shown, and the way to another. */
  tabs: Tab[];
  tab: Tab;
  /** `mixed` is for Practice: Mixed (many lines) instead of one line. */
  setTab: (t: Tab, mixed?: boolean) => void;
  mixed: boolean;
  /** His own games: what he played himself in the opening's positions. */
  stats: OpeningStats;
  /** A node's children, the replies met most worldwide first; the line ids and the groups of the list in that order. */
  order: (n: CourseNode) => CourseNode[];
  ids: string[];
  groups: LineGroup[];
  names: Map<CourseNode, string | undefined> | null;
  book: Book | null;
  progress: Record<string, CourseProgress>;
  /** The line Learn follows, or the one practised. */
  lineId: string;
  setLineId: (id: string) => void;
  /** Learn's line on the board, and how many of its moves stand there at first; kept while he looks at another tab. */
  walk: { sans: string[]; at: number };
  setWalk: (w: { sans: string[]; at: number }) => void;
  /** Puts a line of the course on Learn's board, with `at` of its moves (else where the opening is reached). */
  openLine: (id: string, at?: number) => void;
  /** To Practice, with what should be practised first: lines to refresh, then lines begun. */
  practise: () => void;
}

/** The minutes of this part of the day are over: the gold button leads on to the next part (frame.tsx). */
export const isOut = (ctx: Pick<Ctx, 'day'>): boolean => ctx.day?.left === 0;

/** Where a saved position comes from, for the bookmarks. */
export const saveAs = (o: OpeningDef) => ({ label: `${o.title}, from the openings`, source: 'practice' as const });
