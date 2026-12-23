// The trainer: one level, one memory and one way to pick the next item, behind every practice session (the mixed questions
// of today's 30 minutes, one weak spot, My mistakes, Puzzles, Safe or not?, Board vision, Puzzle rush). These shapes are the contract between the logic
// (src/trainer) and the screens (src/ui/puzzles and the Train page): neither side changes one without the other.
import type { SpotId, VisionLook } from '../contracts/types';
import type { Stretch } from '../core/visionPicker';
import type { FocusKey, RushMode, RushPuzzle, RushRun, RushTheme } from '../rush/types';

/** The four kinds of question today's mix is made of: positions of his own games, puzzles of the collection, safe rounds, looks. */
export type Part = 'mistakes' | 'puzzles' | 'safe' | 'look';
/** today: the mixed questions of today's 30 minutes. aim: ten items on the chosen weak spots. The others: one kind of item each. */
export type TrainerMode = 'today' | 'aim' | 'rush' | Part;

/** Why an item was picked: it comes back after a miss, it trains a weak spot he aims at, or it is simply at his level. */
export type ItemWhy = 'again' | 'aim' | 'level';

/** "Is this move safe?": a move drawn on a position from one of his games. */
export interface SafeRound {
  /** `safe:<game id>:<ply>` */
  id: string;
  gameId: string;
  ply: number;
  /** The position before the move; the side to move is his. */
  fen: string;
  uci: string;
  san: string;
  /** The right answer. */
  safe: boolean;
  /** He played this move in the game (false: a move that was possible there). */
  mine: boolean;
  /** Not safe: every reply (uci) that punishes it best, the best first. Safe: []. */
  replies: string[];
  /** Not safe: replies that punish it too (at least 10 points and half as much as the best), only less. Finding one of these is right as well. */
  also?: string[];
  /** What follows the move (uci, their reply first): the punishment, or for a safe move their best try and why it fails. */
  line: string[];
  /** Winning chance the move loses, in points (0 to 3 for a safe one). */
  cost: number;
  /** The weak spot it trains. A safe move carries the one it looks like, so this never gives the answer away. */
  spot?: SpotId;
}

interface ItemBase {
  /** Stable: the same position is the same item in every mode ("li:..", "own:..", "safe:..", "look:.."). */
  id: string;
  why: ItemWhy;
  spot?: SpotId;
}
/** Find the move: a puzzle from the collection, or a position from his own games. */
export interface PuzzleItem extends ItemBase { kind: 'puzzle'; puzzle: RushPuzzle }
/** Is this move safe? */
export interface SafeItem extends ItemBase { kind: 'safe'; round: SafeRound }
/**
 * Board vision: the looks on one move of one of his games. `stretch.moves` always holds exactly that one move: in 'look'
 * mode the six moves of a stretch come one after the other, in order; in 'today' a move stands alone. The page saves the
 * `vision_attempts` itself (ui/train/vision); the trainer saves only its own record.
 */
export interface LookItem extends ItemBase { kind: 'look'; stretch: Stretch; looks: VisionLook[]; level: number }
export type TrainerItem = PuzzleItem | SafeItem | LookItem;

/** How it went. The first try decides; a hint makes `ok` false. */
export interface ItemResult {
  ok: boolean;
  /** His time on it, without the time he spends reading the answer. */
  ms: number;
  hint?: boolean;
  /** The wrong move he tried (uci). */
  played?: string;
  /** Safe rounds: what he answered (true: "safe"), and whether he then found their punishing reply. */
  said?: boolean;
  sawWhy?: boolean;
}
export interface DoneItem { item: TrainerItem; result: ItemResult; at: number }

/** One sitting. The screen asks for the next item after each one is done. Making one changes nothing and saves nothing. */
export interface Session {
  mode: TrainerMode;
  aims: FocusKey[];
  /** How many items it has; null for one that a clock ends (a rush, the mixed questions of today). */
  total: number | null;
  /** The next item, or null when the session is over (or nothing is left). The same number of done items always gives the same item. */
  next(done: DoneItem[]): TrainerItem | null;
}

/** His puzzle level, worked out from every saved answer. */
export interface Level {
  rating: number;
  /** Give or take, in points (about two times in three the real level is inside). */
  sd: number;
  /** Answers it stands on. */
  n: number;
}
export interface ThemeLevel extends Level { theme: RushTheme }

/** One saved answer (collection `trainer_answers`). */
export interface TrainerAnswer {
  id: string;
  at: number;
  mode: TrainerMode;
  kind: TrainerItem['kind'];
  itemId: string;
  why?: ItemWhy;
  ok: boolean;
  ms: number;
  /** Puzzles from the collection only: his own positions and the safe rounds have no known rating. */
  rating?: number;
  themes?: RushTheme[];
  spot?: SpotId;
  hint?: boolean;
  said?: boolean;
  safe?: boolean;
  sawWhy?: boolean;
}

/** What is remembered about an item he missed (collection `trainer_cards`): it comes back after 1, 3, 7, 16 and 35 days. */
export interface TrainerCard {
  id: string;
  kind: 'puzzle' | 'safe';
  box: number;
  dueAt: number;
  attempts: number;
  correct: number;
  lastAt: number;
}

export interface Summary {
  right: number;
  total: number;
  /** His level before and after the session. */
  before: Level;
  after: Level;
  /** Items of this session that come back, and when the first one does (ms). */
  back: number;
  nextAt?: number;
}

/** Everything the Train page and the sessions show and start (useTrainer). */
export interface Trainer {
  /** The saved answers and the puzzle collection are still being read. */
  loading: boolean;
  error?: string;
  level: Level;
  ready: {
    /** His own positions that can be practised now, and how many the engine still has to check. */
    mistakes: number;
    mistakesWaiting: number;
    /** Safe-or-not rounds that can be asked, and how many positions the engine still has to check. */
    safe: number;
    safeWaiting: number;
    /** Board vision has something to ask. */
    look: boolean;
    /** Puzzles in the collection. */
    puzzles: number;
  };
  /** Best rush per clock, and the last runs (newest first). */
  runs: RushRun[];
  /**
   * `aims`: what to aim at (weak spots, or a broad cause from an old link). aim: the ten items. rush: most of the puzzles.
   * mistakes and safe: only those spots, or those first. today, puzzles and look choose for themselves. None given: everything.
   */
  start(mode: TrainerMode, opts?: { aims?: FocusKey[]; clock?: RushMode }): Session;
  /** Saves an answer and updates the memory (and the schedule of his own position). Never rejects: see `error`. */
  answer(mode: TrainerMode, item: TrainerItem, result: ItemResult): Promise<void>;
  /**
   * The session is over, also when he leaves half-way: `done` holds the items he answered. Waits for answers still being
   * saved, saves the rush run when it was one (with the rating it began at), and says how it went.
   */
  finish(session: Session, done: DoneItem[], rush?: RushRun): Promise<Summary>;
}
