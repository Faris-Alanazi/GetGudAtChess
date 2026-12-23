// Every measurement constant lives here. Do not scatter numbers through the code.

export const ENGINE = {
  workerUrl: '/engine/stockfish-19-lite-single.js',
  pass1Nodes: 250_000,
  pass1Lines: 2,
  pass2Nodes: 1_000_000,
  pass2Lines: 3,
  /** Stored with every analysis made with Lite at Standard (the default). Other engines and strengths get their stamp from
   *  stampFor (src/engine/presets.ts); a game waits again only when the grading part (the last, v2) differs. */
  // v2 (19 Dec 2026): the grading study's deep pass (positions on the +-10 cap and the sacrifice sniff,
  // core/analyse.ts deepPlan), so the mate facts become real. Every analysis saved with v1 is waiting again
  // (ui/analyse/runStore.ts waitingGames) and is re-analysed once by the normal run.
  budgetVersion: 'sf19-lite-250k-1m-v2',
  exploreNodes: 300_000,
};

/** Winning chance from the engine score: 50 + 50 * (2 / (1 + exp(-k * cp)) - 1). */
export const WIN = { k: 0.00368208, cpCap: 1000 };

/** Move labels by winning-chance points lost (loss <= value). Above `mistake` is a blunder. */
export const LABELS = { excellent: 2, good: 5, inaccuracy: 10, mistake: 20 };

/**
 * A game's accuracy: the plain average of the side's move accuracies (raw), shown as 100 - k * (100 - raw) ^ p,
 * kept between 0 and 100. A perfect game shows 100. k and p were fitted on a set of analysed games against the
 * accuracy a popular chess site shows for them, so the number reads on a familiar scale. It is this app's own
 * estimate, not that site's formula.
 */
export const ACCURACY_SCALE = { k: 2.84, p: 0.89 } as const;
/** A move played in an already lost position (winning chance below `below`) counts `weight` instead of 1 in a side's
 * game accuracy: in a lost game such moves lose almost nothing and used to read near 100 (core/win.ts playerAccuracy). */
export const ACCURACY_LOST = { below: 10, weight: 0.4 } as const;

export const LEDGER_MIN_LOSS = 5;      // a move enters the ledger at this loss
export const MISTAKE_LOSS = 10;        // "a mistake" in rates
export const BIG_MISTAKE_LOSS = 20;
export const DECIDED = { high: 95, low: 5 };
export const WINNING = 75;
export const LOSING = 25;

/** Clock states: estimated game time = base + estMoves * increment. */
export const CLOCK = { low: 0.1, panic: 0.03, estMoves: 40 };

/** A winning shot: best beats second-best by `gap` and leaves the player at `minWin` or more. */
export const SHOT = { gap: 15, minWin: 60 };
export const SAFETY_DEPTH_PLIES = 3;
export const SPEED_BANDS = { fast: 3, slow: 10 };   // seconds on a move
export const RECENCY = { halfLifeGames: 50, halfLifeClock: 25 };
export const MIN_EVENTS = { headline: 30, sub: 10 };
/**
 * A part of the game with fewer of a side's moves than this shows "–" on the game report: from 1 to 6 moves the
 * number swings by about 30 points on a single move.
 */
export const MIN_PHASE_MOVES = 7;
/** A week's point for opening, middle game or endgame accuracy needs at least this many of the player's moves in that part. */
export const MIN_PHASE_WEEK_MOVES = 20;
export const OPENING_CAP_MOVE = 15;    // the middlegame starts no later than after White's 15th move
export const MIN_PLIES_FOR_MATRIX = 10;
export const WEEK_THIN_GAMES = 5;
export const SESSION_GAP_MS = 30 * 60 * 1000;

export const SRS_DAYS = [0, 1, 3, 7, 16, 35];
export const DRILL_MIN_COST = 10;
export const DRILL_ACCEPT_WITHIN = 2;
/**
 * The engine's deeper check of every mistake position: its search and its lines. A move within DRILL_ACCEPT_WITHIN
 * of the best is right; within `goodWithin` it is a good move (accepted, and the best is shown); below that it is
 * wrong. The position is only practised when the engine's lines reach a wrong move, so it knows where "good" ends.
 */
export const DRILL_CHECK = { version: 2, nodes: 1_000_000, lines: 5, goodWithin: 8 };

export const FORECAST = { windowDays: 56, minGames: 30 };

export const PIECE_VALUE = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 } as const;
