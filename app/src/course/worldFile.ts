// The worldwide numbers that come with the app: scripts/course-tool.mjs check writes openings/<id>.world.json, what
// players on Lichess answered in every position of the opening where the other side moves. They show at once, and
// also without a Lichess key; Lichess is asked only for positions outside the course (explorer/useWorld.ts).
// Each file is its own small download, fetched when a page needs that opening. (This is not in lines.ts because the
// tool bundles that file for plain Node, where import.meta.glob does not exist.)
import type { Color } from '../contracts/types';
import type { WorldAnswer } from '../contracts/explorer';
import { knownWorld, seedWorld } from '../explorer/useWorld';
import type { CourseNode } from './tree';
import type { CourseOpening } from './types';
import { worldReplies } from './world';

/** Position (the first four fields of a FEN) → its games, and its moves: [san, uci, white won, draws, black won]. */
export type WorldFile = Record<string, { games: number; moves: [san: string, uci: string, white: number, draws: number, black: number][] }>;

const FILES = import.meta.glob<WorldFile>('./openings/*.world.json', { import: 'default' });
const asked = new Map<CourseOpening, Promise<void>>();

/** The file's positions as Lichess answers them. White's, Black's and drawn games are those of the moves listed. */
export function answersOf(file: WorldFile): [key: string, answer: WorldAnswer][] {
  return Object.entries(file).map(([key, p]) => {
    const moves = p.moves.map(([san, uci, white, draws, black]) => ({ san, uci, games: white + draws + black, white, draws, black }));
    const sum = (k: 'white' | 'draws' | 'black') => moves.reduce((n, m) => n + m[k], 0);
    return [key, { status: 'ok', games: p.games, white: sum('white'), draws: sum('draws'), black: sum('black'), moves }];
  });
}

/** Loads an opening's numbers, once. One without a file, or a file that does not load: Lichess is asked as before. */
export function shipWorld(id: CourseOpening): Promise<void> {
  let p = asked.get(id);
  if (!p) {
    const file = FILES[`./openings/${id}.world.json`];
    p = (file ? file().then((f) => seedWorld(answersOf(f))) : Promise.resolve()).catch(() => { asked.delete(id); });
    asked.set(id, p);
  }
  return p;
}

/** All openings' numbers: for the pages that show any position (the library, the worldwide list on a board). */
export const shipAllWorlds = (): Promise<unknown> =>
  Promise.all(Object.keys(FILES).map((f) => shipWorld(/([^/]+)\.world\.json$/.exec(f)![1] as CourseOpening)));

/** How well a side did in those games: wins, with a draw as half (0 to 1). Null without games. */
export function scoreOf(a: Pick<WorldAnswer, 'white' | 'draws' | 'black'>, side: Color): number | null {
  const all = a.white + a.draws + a.black;
  return all > 0 ? ((side === 'white' ? a.white : a.black) + a.draws / 2) / all : null;
}

/** The replies after a node, the most played worldwide first where the numbers are known; else as they come. */
export function worldFirst(n: CourseNode, kids: CourseNode[] = n.children): CourseNode[] {
  const a = kids.length > 1 ? knownWorld(n.fen) : null;
  return a?.games ? worldReplies(a, kids).kids : kids;
}
