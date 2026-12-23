// The openings course: each opening is a tree of moves. The player's side has one move in every position (the
// repertoire); the other side has the replies that are met most: at most three, and a fourth only where one game in
// twenty goes on with it. Every move has one short idea.
import type { Color } from '../contracts/types';

export type { Color };

/** A mark on the board for one move: an arrow (from + to) or a coloured square (from only). */
export interface CourseDraw { from: string; to?: string; tone: 'green' | 'blue' | 'red' | 'orange' | 'yellow' }

/**
 * One move of a line, with what it is for. `also`: other moves of the other side, at this very point, that the
 * course answers the same way (3.Nd2 beside 3.Nc3). They are counted with this move in the player's games.
 */
export interface CourseMove { san: string; idea: string; draw?: CourseDraw[]; also?: string[] }

/** The openings of the course. The id is also the last part of the address (/train/openings/vienna). */
export type CourseOpening =
  | 'caro-kann' | 'ponziani'
  // White, one for every main answer to 1.e4: 1...e5, 1...c5, 1...e6, 1...c6, 1...d5
  | 'vienna' | 'alapin' | 'french-advance' | 'caro-advance' | 'scandinavian'
  // Black: three against 1.e4, two against 1.d4
  | 'sicilian' | 'french' | 'two-knights' | 'slav' | 'kings-indian';

/** One line of an opening, from move 1 to the end of the line (a leaf of the opening's tree). */
export interface CourseLine {
  id: string;
  opening: CourseOpening;
  side: Color;
  moves: CourseMove[];
}

/** What the games look like. */
export type OpeningStyle = 'attacking' | 'solid' | 'flexible';

/** One idea of the opening, shown on a board: where the pieces go, which pawn to push, where to attack. */
export interface CoursePlan {
  /** Two to six words: "Push ...d5 when you can". */
  title: string;
  /** One or two short sentences. */
  text: string;
  /** The moves from the start to the position that shows it best. */
  moves: string[];
  /** The idea on that position: one to four marks. */
  draw: CourseDraw[];
}

/** A trap that really happens in the opening, played through to the end. */
export interface CourseTrap {
  id: string;
  /** Two to six words: "The bishop that eats on f7". */
  title: string;
  /** yours: they make the mistake and he punishes it. theirs: the mistake is his, so he must know it. */
  whose: 'yours' | 'theirs';
  /** One or two short sentences: what goes wrong. */
  text: string;
  /** The moves from the start of the game to the end of the trap, each with its idea. */
  moves: CourseMove[];
  /** Which move is the mistake (1 for the first move of the game, 2 for the reply, and so on). */
  mistake: number;
}

/** An opening: its lines make a tree, merged move by move from the start. */
export interface OpeningDef {
  id: CourseOpening;
  side: Color;
  /** "Caro-Kann" */
  title: string;
  /** The moves that start it, as a reader writes them: "1.e4 c6". */
  start: string;
  /** One line: what the opening is about. */
  idea: string;
  /** Where the opening counts as reached in the player's games, as moves from the start (its picture, too). */
  reached: string[];
  /** Other first moves of the other side that it meets with the same set-up ("c4" and "Nf3" for the King's Indian): the map names it there too. */
  alsoAgainst?: string[];
  /** One of the two openings the player plays most: shown first and big. */
  main: boolean;
  style: OpeningStyle;
  /** One or two sentences: why play it, and what the games look like. */
  why?: string;
  /** One honest sentence about its weak side ("The engine gives White a little more."). */
  careful?: string;
  /** The position of the card's picture, as moves from the start; `reached` when missing. */
  picture?: string[];
  /** Its ideas, three of them, the most important first. */
  plans?: CoursePlan[];
  /** One to three traps. */
  traps?: CourseTrap[];
  lines: CourseLine[];
}

/** Saved progress for one line (collection `course_progress`). */
export interface CourseProgress {
  id: string;
  seenAt?: number;
  attempts: number;
  cleanRuns: number;
  slips: number;
  learnedAt?: number;
  lastAt?: number;
  /** A learned line comes back: when it should be played through again, and how many refreshes in a row were clean (-1: the last run had a slip). */
  dueAt?: number;
  fresh?: number;
}
