// Puzzle rush: the shapes.
import type { LeakCause, SpotId } from '../contracts/types';

/** What a rush can aim at: one of the precise weak spots, or (in older saved runs and links) a broad cause. */
export type FocusKey = SpotId | LeakCause;

export type RushTheme = 'fork' | 'pin' | 'skewer' | 'discovered' | 'hanging' | 'trapped' | 'removeDefender'
  | 'mate1' | 'mate2' | 'backRank' | 'defence' | 'quiet' | 'endgame' | 'promotion' | 'opening' | 'other';

export interface RushPuzzle {
  id: string;                    // 'own:<drill id>' or 'li:<lichess id>'
  source: 'own' | 'lichess';
  fen: string;                   // what the player sees; the side to move is the solver
  solution: string[];            // uci from `fen`: the player's move, their reply, the player's move...
  accepted?: string[];           // own positions: every first move that counts as right
  rating: number;                // own positions: 1000
  themes: RushTheme[];
  lead?: { fen: string; uci: string };   // the move that led to `fen`, played on the board first
  cause?: LeakCause; gameId?: string; ply?: number;   // own positions
  spot?: SpotId;                 // own positions: the precise weak spot, once the game has been recounted
  playedSan?: string;            // own positions: the move the player played in the game
  threat?: RushTheme[];          // own positions the player had to defend: the trick the other player had
}

export type RushMode = 'clock5' | 'clock3' | 'noclock';

export interface RushItem {
  puzzleId: string;
  source: 'own' | 'lichess';
  themes: RushTheme[];
  rating: number;
  ok: boolean;
  ms: number;
  fen: string;
  solution: string[];
  played?: string;
}

export interface RushRun {
  id: string;
  at: number;
  mode: RushMode;
  focus: FocusKey[];
  score: number;
  strikes: number;
  ms: number;
  items: RushItem[];
  /** The puzzle rating the run began at (his level less 350). Runs without it are from before 23 Dec 2026: they all began
   *  at 600 with his own positions mixed in, so their scores are not comparable with the later ones. */
  start?: number;
}
