// Shared data shapes. Every module imports from here.
// Do not change a shape without the coordinator: other modules are built against it in parallel.

export type Color = 'white' | 'black';
export type Speed = 'bullet' | 'blitz' | 'rapid' | 'daily';
export type ProfileSpeed = 'blitz' | 'rapid' | 'all';
export type Phase = 'opening' | 'middlegame' | 'endgame';
export type ClockState = 'normal' | 'low' | 'panic' | 'unknown';
export type PieceRole = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
/** chesscom: brought in from chess.com. app: played here against the bot (alone or with the coach). manual: added by hand. */
export type GameSource = 'chesscom' | 'app' | 'manual';
export type Result = 'win' | 'loss' | 'draw';
export type Termination =
  | 'checkmate' | 'resignation' | 'timeout' | 'stalemate' | 'abandoned'
  | 'repetition' | 'insufficient' | 'agreement' | 'other';
export type MoveLabel = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'miss';

/** The rule by which a game ended drawn on the board (core/drawn.ts): threefold repetition, the 50-move rule, insufficient material, stalemate. */
export type DrawKind = 'repetition' | 'fifty' | 'material' | 'stalemate';

export interface GameRecord {
  id: string;                 // chess.com game uuid, "app-<ms timestamp>" (played here; "app-resigned-<paused id>" when resigned in My games) or "hand-<ms timestamp>" (added by hand)
  source: GameSource;
  url?: string;
  pgn: string;                // full PGN; clock comments {[%clk h:mm:ss.s]} when known
  playedAt: number;           // ms since epoch, when the game ended
  timeControl: string;        // "300+3", "600", "180+2"
  baseSeconds: number;
  incrementSeconds: number;
  speed: Speed;
  rated: boolean;
  playerColor: Color;
  playerName: string;
  opponentName: string;
  playerRating?: number;      // the player's rating after the game (chess.com)
  opponentRating?: number;
  result: Result;             // from the player's side
  termination: Termination;
  plyCount: number;
  eco?: string;
  openingName?: string;       // e.g. "Vienna Game" (from chess.com's ECOUrl, move suffix removed)
  openingFamily?: string;     // name up to the first of: Opening, Defense, Game, Gambit, Attack, System
  /** Chess.com's own accuracy for this game (its private formula, CAPS2), when the game was reviewed there. */
  chesscomAccuracy?: { player: number; opponent: number };
  botLevel?: number;          // app games only
  coached?: boolean;          // app games where the player had help (the coach, a take-back, the colours); excluded from the matrix
  /** App games: a normal game ('bot') or with the coach ('coach'). For the label only (ui/games/origin.ts); `coached` decides what
   *  counts. Games saved before 20 Dec 2026 have none; until 23 Dec 2026 a game with the coach could be saved as 'bot'. */
  appMode?: 'bot' | 'coach';
  /** Games added by hand: where they were played (over the board, online on another site, somewhere else). */
  venue?: 'board' | 'online' | 'other';
}

export interface ParsedMove {
  ply: number;                // 1 = White's first move
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;                // "e2e4", "e7e8q"
  fenBefore: string;
  fenAfter: string;
  clock?: number;             // the mover's seconds left after the move
}
export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  moves: ParsedMove[];
}

export interface EngineLine {
  uci: string;                // first move of the line
  san: string;
  cp?: number;                // side-to-move view
  mate?: number;              // side-to-move view; positive = the side to move mates
  win: number;                // 0..100 winning chance for the side to move
  pv: string[];               // uci moves
  depth: number;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: Color;
  isPlayer: boolean;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  winBefore: number;          // the mover's winning chance before the move, with best play
  winAfter: number;           // the mover's winning chance after the move
  loss: number;               // max(0, winBefore - winAfter)
  accuracy: number;           // 0..100 for this move
  label?: MoveLabel;          // absent: no mark, the loss could not be worked out (core/win.ts labelFor, core/marks.ts withMarks)
  bestUci?: string;
  bestSan?: string;
  secondWin?: number;         // the mover's winning chance had the mover played the engine's second-best move
  whiteWinAfter: number;      // White's winning chance after the move (for the evaluation bar)
  phase: Phase;
  clockAfter?: number;
  timeSpent?: number;         // seconds used on this move
  clockState: ClockState;     // the mover's clock state before the move
  decided: boolean;           // winBefore >= 95 or <= 5
  bestIsForcing?: boolean;    // the engine's best move was a check or a capture
  mateIn?: number;            // forced mate after the move played, from the mover's view: + the mover mates in N, - the mover is mated in N, 0 the mover has just mated. Absent when there is no forced mate
  bestMateIn?: number;        // the same for the engine's best move instead, from the same mover's view. Absent when the engine saw no forced mate there
  secondBest?: { cp?: number; mateIn?: number };   // what the engine's second-best move was worth, from the mover's view (centipawns, or a mate distance). Absent when the engine reported only one line
  deep?: boolean;             // the deeper second pass was run on fenBefore
  lines?: EngineLine[];       // second-pass lines from fenBefore
  refutation?: string[];      // second-pass best line for the opponent after the played move (uci)
  special?: 'brilliant' | 'great';   // worked out by core/special.ts; only to be read when GameAnalysis.specialVersion is current
  specialWhy?: SpecialWhy;    // the reason for that mark, so it can be shown and checked
  missWhy?: MissWhy;          // when `label` is 'miss': which chance was let slip (core/marks.ts missOf)
  deepWinAfter?: number;      // the last move of a game only: the mover's winning chance after it from the deep look at the final position, when the deep lines before it did not include the move (core/analyse.ts), so Brilliant and Great compare two numbers of the same depth
  drawnEnd?: DrawKind;        // the last move of a game only: it left a draw by rule on the board, so it is worth 50 after it (core/drawn.ts, decisions §8)
  brilliantCheck?: BrilliantCheck;   // a move the Brilliant rule picks: the deeper search that decides whether it really is Brilliant (core/special.ts checkedVerdict)
}

/**
 * The deep Brilliant check of one move (core/special.ts, core/brilliant.ts): the move is only marked Brilliant when the
 * Brilliant rule still holds at a search of `nodes` nodes (10 million or more), on the engine the game was analysed with.
 */
export interface BrilliantCheck {
  nodes: number;              // the size of the search, in nodes
  engine: 'lite' | 'full';    // the engine it ran on (src/engine/files.ts EngineKind)
  /** The engine's lines in the position before the move and after it, at that size. Both absent when the analysis's own
   *  second look (this move's `lines` and the next move's) was already that deep: then those lines are the check. */
  before?: EngineLine[];
  after?: EngineLine[];       // [] when the game ended with the move (no move to search)
}

/** Why a move is a Miss: a forced mate given up, or a winning chance the opponent had handed over. */
export interface MissWhy {
  kind: 'mate' | 'chance';
  mateIn?: number;            // mate: the mover had mate in this many with the engine's best move
}

/** Why a move got its Brilliant or Great mark. */
export interface SpecialWhy {
  gave?: string;              // brilliant: the pieces the mover gave up, as letters (p n b r q), after equal trades cancel out
  took?: string;              // brilliant: the pieces the mover took for them
  outcome?: 'still_down' | 'wins_more' | 'mate';   // brilliant: how it stands four moves later
  altUci?: string;            // great: the mover's best other move
  altGap?: number;            // great: how many points (mate-aware scale, core/win.ts lineValue) worse that other move was
  altValue?: number;          // great: what that other move was worth for the mover (same scale); below 25 = it loses
  turned?: boolean;           // great: given because the move turned the game, not because it was the only good move
}

export type LeakCause =
  | 'allowed_mate' | 'hung_piece' | 'walked_into_tactic' | 'missed_threat' | 'missed_shot'
  | 'endgame_technique' | 'opening_slip' | 'conversion_slip' | 'quiet_mistake';
export type TacticTag =
  | 'fork' | 'pin' | 'skewer' | 'discovered_attack' | 'hanging_piece' | 'removing_defender'
  | 'trapped_piece' | 'double_check' | 'back_rank_mate' | 'mate_in_1' | 'mate_in_2' | 'mate_in_3'
  | 'promotion' | 'unclear';

/**
 * The precise kind of a costly move (core/spots.ts): the question that would have caught it, then what was missed.
 * threat.* = "Threat?", chance.* = "Chance?", better.* = "Better?" (nothing won or lost at once). safe.* = the move
 * itself was not safe: filed under "Threat?" with the "Safe?" shield (framework/lines.ts SPOT_GROUP); the ids keep
 * "safe." because saved data uses them.
 */
export type SpotId =
  | 'threat.ignored'       // a piece was already attacked, and the move did not save it
  | 'chance.mate'          // a checkmate was there
  | 'chance.free_piece'    // a piece or pawn that nothing protected
  | 'chance.trade'         // a capture that wins material although the piece was protected
  | 'chance.fork'          // one piece attacks two at once
  | 'chance.check'         // a check, then a piece is taken
  | 'chance.attack'        // an attack on a piece that is then won
  | 'chance.wrong_piece'   // the right piece was taken, but the best move takes it with another piece
  | 'chance.later'         // material is won later in the engine's line; no simple pattern
  | 'safe.mate'            // the move allows checkmate
  | 'safe.into_take'       // the piece that moved can be taken where it now stands
  | 'safe.exposed'         // the move left another piece open: its protector moved away or was blocked, or a line opened
  | 'safe.fork'            // the move allows a fork
  | 'safe.check'           // the move allows a check, then a piece is taken
  | 'safe.trapped'         // the move allows an attack on a piece that is then lost
  | 'safe.guard_taken'     // the move lets them take the only protector, then the piece
  | 'safe.pawn_through'    // the move lets a pawn become a queen
  | 'safe.later'           // material is lost in a way the code cannot name; no simple pattern
  | 'better.opening'       // nothing won or lost at once: a weaker move in the opening
  | 'better.endgame'       // ... in the endgame
  | 'better.winning'       // ... in a winning position
  | 'better.calm';         // ... anywhere else

/** One row per player move that lost 5 points of winning chance or more. */
export interface LedgerEvent {
  id: string;                      // `${gameId}:${ply}`
  gameId: string;
  ply: number;
  playedAt: number;
  speed: Speed;
  cause: LeakCause;
  /** The precise kind (core/spots.ts). Missing on an analysis counted with older rules, until it is counted again. */
  spot?: SpotId;
  tags: TacticTag[];
  phase: Phase;
  clockState: ClockState;
  cost: number;                    // winning-chance points lost
  fenBefore: string;
  playedSan: string;
  playedUci: string;
  bestSan?: string;
  bestUci?: string;
  refutation?: string[];
  timeSpent?: number;
  punisherRole?: PieceRole;        // the piece that carried out the punishment
  punisherDistance?: number;       // squares it travelled (largest of file and rank distance)
  depthPlies?: number;             // plies until material or mate was won: 1, 3, 5...
  bestIsForcing?: boolean;
  unpunished?: boolean;            // the opponent's reply also lost >= 10
  followedByAnother?: boolean;     // another player loss >= 10 within the player's next 3 moves
}

/** A moment where the player could win something. */
export interface ChanceEvent {
  id: string;                      // `${gameId}:${ply}:chance`
  gameId: string;
  ply: number;                     // the player's move at that moment
  playedAt: number;
  speed: Speed;
  kind: 'winning_shot' | 'punish'; // winning_shot = one move clearly best; punish = the opponent just erred
  found: boolean;
  tags: TacticTag[];
  mateIn?: number;
  bestIsForcing: boolean;
  timeSpent?: number;
  clockState: ClockState;
}

/** The opponent's last move created a one-move threat. */
export interface ThreatEvent {
  id: string;                      // `${gameId}:${ply}:threat`
  gameId: string;
  ply: number;                     // the player's reply
  playedAt: number;
  speed: Speed;
  threat: 'capture' | 'mate';
  handled: boolean;
  clockState: ClockState;
}

export interface GameSummary {
  accuracy: number;                              // the player's game accuracy
  accuracyByPhase: Partial<Record<Phase, number>>;
  playerMoves: number;
  movesByPhase: Partial<Record<Phase, number>>;  // the player's moves per phase
  winAtMove12?: number;                          // the player's winning chance after White's 12th move
  developedBy10: number;                         // the player's minor pieces off their start squares after move 10 (0..4)
  castledByMove?: number;                        // move number the player castled; undefined if never
  earlyQueenMoves: number;                       // the player's queen moves in the first 8 moves
  samePieceTwice: number;                        // times the player moved an already-moved piece in the first 8 moves
  lowClock: boolean;                             // the player's clock reached 'low'
  panicClock: boolean;
  clockAtMove: { m10?: number; m20?: number; m30?: number };  // the player's seconds left
  maxWin: number;                                // highest winning chance the player had
  minWin: number;
  reachedWinning: boolean;                       // the player had >= 75 while not in clock panic
  reachedLosing: boolean;                        // the player had <= 25
  firstBigMistakeBy?: 'player' | 'opponent';     // who made the first loss >= 20
  decidingEventId?: string;                      // largest ledger cost in a game the player did not win
  mateChances: { in1: [found: number, total: number]; in2: [found: number, total: number]; in3: [found: number, total: number] };
  matesAllowed: number;
  endgameReached: boolean;
  endgameEntryWin?: number;                      // the player's winning chance when the endgame began
  stalemateWhileWinning: boolean;
}

export interface GameAnalysis {
  id: string;                  // same as gameId
  gameId: string;
  budgetVersion: string;
  analysedAt: number;
  status: 'complete';
  specialVersion?: number;     // the rules (core/special.ts SPECIAL_VERSION) the Brilliant and Great marks in `moves` were worked out with
  eventsVersion?: number;      // the rules (core/events.ts EVENTS_VERSION) the ledger, chances and threats were worked out with
  brilliantStamp?: string;     // every Brilliant candidate in `moves` has had the deep check of this stamp (core/brilliant.ts BRILLIANT_STAMP); absent or older: the catch-up still has to look
  moves: MoveRecord[];
  ledger: LedgerEvent[];
  chances: ChanceEvent[];
  threats: ThreatEvent[];
  summary: GameSummary;
  /** The same events seen from the opponent's side: the yardstick "the players you face". */
  opponent?: OpponentSide;
  /** What the analysis took and used (core/runner.ts): the real timings behind every time estimate (engine/timing.ts). */
  timing?: AnalysisTiming;
}

/**
 * The opponent's events and summary for one game, worked out with the same rules as the player's
 * (core/opponent.ts). Only read when `version` is current.
 */
export interface OpponentSide {
  version: number;
  ledger: LedgerEvent[];
  chances: ChanceEvent[];
  threats: ThreatEvent[];
  summary: GameSummary;
}

export interface Drill {
  id: string;                  // `${gameId}:${ply}` for mistake drills
  kind: 'mistake';
  fen: string;
  sideToMove: Color;
  acceptedUci: string[];       // any of these is correct
  goodUci?: string[];          // good moves that are not the best (from the engine's deeper check): accepted, with the best shown
  bestSan: string;
  playedSan: string;           // what the player played in the game
  cause: LeakCause;
  /** The precise kind of the mistake (core/spots.ts), copied from its ledger event. */
  spot?: SpotId;
  tags: TacticTag[];
  gameId: string;
  ply: number;
  createdAt: number;
  box: number;                 // 0..5, index into SRS_DAYS
  dueAt: number;
  attempts: number;
  correct: number;
  lastMs?: number;             // time taken on the last attempt
  /** Its move is no longer costly in the game's analysis (core/drills.ts reconcileDrills): kept with its history, never shown or counted. */
  retired?: true;
}

/**
 * The engine's second, deeper look at a practice position from the player's mistakes (server/vision/job.ts). A position is
 * only practised when its answer is clear: every move about as good as the best counts as right, and the next
 * move is clearly worse. The move the player played in the game must be one of the clearly worse ones.
 */
export interface DrillCheck {
  id: string;                  // the drill id
  version: number;             // config DRILL_CHECK.version
  nodes: number;
  checkedAt: number;           // ms epoch
  clear: boolean;
  accepted: string[];          // right: every move (uci) within DRILL_ACCEPT_WITHIN of the best
  good: string[];              // good, but not the best: within DRILL_CHECK.goodWithin of the best
  lines: { uci: string; win: number }[];   // the engine's top moves, best first (winning chance, side to move)
  why?: 'many_good_moves' | 'played_move_is_fine' | 'best_move_changed' | 'no_moves';
}

/** The modes that can have a rating goal, each its own. */
export type GoalSpeed = 'bullet' | 'blitz' | 'rapid';
/** One rating goal: a rating to reach by a date, in one mode (eval/goal.ts). */
export interface ModeGoal {
  rating: number;
  start: number;               // ms epoch: the day the goal was set
  date: number;                // ms epoch: the day to reach it
  from: number;                // the rating on the day it was set (0 = no rated game in this mode then)
}
export type Goals = Partial<Record<GoalSpeed, ModeGoal>>;

/**
 * One mission at a time, about a week long, picked from why he loses and checked by itself in his real games
 * (eval/mission.ts; collection `missions`). Only what was asked is saved: how it went is worked out from the games.
 */
export type MissionKind = 'unsafe' | 'chances' | 'clock';
export interface Mission {
  id: string;                  // the week it began in: "2026-W52"
  from: number;                // ms epoch: when he got it. Games before it never count
  to: number;                  // ms epoch: a Monday 00:00, 3 to 10 days later
  kind: MissionKind;
  /** The number to reach in each mode, and his usual one when he got it; a mode with too few games before has none. */
  targets: Partial<Record<'blitz' | 'rapid', { target: number; usual: number }>>;
  /** Why this one: how many of his last lost games this kind of thing decided (of: all that were looked at). */
  why: { n: number; of: number };
}

export interface Settings {
  id: 'settings';
  username: string;                         // chess.com username
  welcomeDone?: boolean;                    // the welcome steps were finished or skipped
  goals?: Goals;                            // a goal for each mode; {} = none set. Read it with eval/goal.ts goalsOf
  goalRating?: number;                      // old, with the next three: the one goal for blitz and rapid of before 22 Dec 2026. Moved to `goals` once (goalsOf), never written again
  goalStart?: number;                       // old
  goalDate?: number;                        // old
  startRatings?: { blitz: number; rapid: number };   // old
  boardTheme: string;
  pieceSet: string;
  soundSet: 'walnut' | 'marble' | 'velvet' | 'studio' | 'sfx' | 'futuristic' | 'piano' | 'nes' | 'wood' | 'soft' | 'crisp' | 'off';   // the first four are the app's own (ui/board/sounds.ts); sfx to nes are recorded sets (files in public/sounds), kept for saved choices only
  showCoordinates: boolean;
  squareNames?: boolean;                    // a small name (e4) in the corner of every square; off when undefined
  recordedSoundsOffered?: boolean;          // old: the one-time switch to the recorded sound set (Nov 2026) has been made
  ownSounds?: boolean;                      // the one-time switch to the app's own sound sets (Dec 2026) has been made
  soundVolume?: number;                     // 0 to 100; 80 when undefined (ui/board/sounds.ts)
  showLegalMoves: boolean;
  animationMs: number;
  analysisWorkers: number;                  // 0 = automatic
  analysisRest?: boolean;                   // long runs rest 5 minutes after every hour (ui/analyse/runStore.ts REST_PLAN); on when undefined
  analyseOnThisDevice: boolean;
  engine?: 'lite' | 'full';                 // Game Review engine; Lite when undefined (src/engine/settings.ts)
  strength?: 'fast' | 'standard' | 'deep' | 'maximum';   // Game Review strength; Standard when undefined
  gradingLines?: 3 | 5;                     // the lines the grading compares: 3 = the top 2, 3 on key moves; 5 = the top 5 (engine/presets.ts GradingLines; default in engine/settings.ts)
  boardLines?: number;                      // analysis board: lines shown, 1 to 5; 3 when undefined
  boardSeconds?: number;                    // analysis board: thinking time in seconds, 0 = until stopped
  playCheck?: 'fast' | 'standard';          // Play page: how hard the engine checks each of your moves; Standard when undefined (server/coach/play.ts PLAY_CHECK_NODES)
  coachStyle?: 'gentle' | 'straight' | 'roast';   // how the coach made of rules talks (coach/brain/talk.ts); straight when undefined
  coachAloud?: boolean;                     // the coach reads his lines aloud, wherever he talks; off when undefined
  coachVoice?: 'own' | 'chosen';            // with the computer's own voice, or the one chosen in Settings (ElevenLabs); own when undefined
  coachAi?: boolean;                        // the coach's AI hears what the rules don't understand (needs a Claude key); on when undefined
  lastSyncAt?: number;
  etags?: Record<string, string>;
  boardEffects?: boolean;                   // move effects and animations; on when undefined
  showChecklist?: boolean;                  // show the questions before every move while playing; on when undefined
}

// ---------- The questions before every move (the player's routine) ----------

/**
 * The questions before every move: their_move = "Threat?", forcing = "Chance?". my_move_safe = "Safe?", the check
 * before letting go of the piece: the shield that is part of every step, not a question of its own.
 * loose_pieces is not a step of the routine: it is what to look for in all of them (kept as eye training).
 * The names are the old internal ones; saved data uses them, so they stay.
 */
export type CheckKind = 'their_move' | 'forcing' | 'my_move_safe' | 'loose_pieces';

/** One answer in a question drill, or one stop in a game with the coach. */
export interface CheckAttempt {
  id: string;
  at: number;                               // ms epoch
  kind: CheckKind;
  source: 'drill' | 'practice_game';
  fen: string;
  correct: boolean;
  ms: number;                               // time taken
  gameId?: string;
  /** True when `ms` is a whole move's thinking time (a stop in a game with the coach), not one question's: never used for speed. */
  untimed?: boolean;
}

// ---------- board vision (the practice since 22 November 2026) ----------

/** The three looks after every move: what it attacks, what is in danger, what got or lost protection. */
export type VisionLook = 'attacks' | 'danger' | 'protection';

/** One look at one move: piece by piece, what the player found, missed and tapped by mistake. */
export interface VisionAttempt {
  id: string;                               // `${gameId}:${ply}:${look}:${at}`
  at: number;                               // ms epoch
  look: VisionLook;
  gameId: string;
  ply: number;                              // the move the player looked at
  fen: string;                              // the position after that move
  answer: number;                           // pieces in the right answer (0: "Nothing" was right)
  found: number;
  missed: number;
  wrong: number;                            // pieces tapped that are not in the answer
  ms: number;                               // time for this look
  level: number;                            // 1..5, the level the player practised at
  source: 'drill' | 'game';
}

/**
 * The engine's second opinion on look 2 (what is in danger) for every move of one game, worked out once by
 * the dev server (server/vision/job.ts). Look 2 is only asked on a move where the rule and the engine agree.
 */
export interface VisionCheckFile {
  id: string;                               // the game id
  version: number;                          // the rules it checked (core/vision.ts VISION_VERSION)
  nodes: number;                            // engine search size per look
  checkedAt: number;                        // ms epoch
  ok: number[];                             // plies where they agree on every piece that can be taken
  checks: number[];                         // plies that give check (look 2 is not asked there)
  differs: number[];                        // plies where they do not agree (look 2 is not asked there)
}

// ---------- bookmarks ----------

/** A position the player saved to look at again later. */
export interface Bookmark {
  id: string;
  fen: string;
  createdAt: number;                        // ms epoch
  /** Where it was saved, in plain words: "Normal game against the bot, move 14, White to move". */
  label: string;
  note?: string;                            // the player's own words, added later
  source: 'play' | 'game' | 'board' | 'practice';
  gameId?: string;                          // the saved game it belongs to, when there is one
  ply?: number;                             // the move of that game
  orientation?: Color;                      // the side at the bottom when it was saved
}

// ---------- evaluation outputs ----------

export type ScoreUnit = 'percent' | 'per100moves' | 'points' | 'seconds' | 'count';
export interface SkillScore {
  id: string;
  name: string;                 // plain English
  help: string;                 // one plain sentence: what it means and which way is good
  value: number | null;
  unit: ScoreUnit;
  low?: number;                 // 90% range, for percent rates
  high?: number;
  n: number;                    // examples behind it
  status: 'ok' | 'early' | 'none';   // early = fewer examples than the minimum
  higherIsBetter: boolean;
  breakdown?: { label: string; value: number; unit: ScoreUnit; n: number }[];
  /** The standard error of `value` (how much it could move by chance), when it can be worked out. */
  se?: number;
  /** What the number is compared with (eval/verdict.ts). */
  yardstick?: Yardstick;
  /** Strong, OK or Needs work against the yardstick; null when there is no fair verdict (see noVerdict). */
  verdict?: Verdict | null;
  noVerdict?: 'few_examples' | 'no_yardstick' | 'not_ready';
  /** For no_yardstick: why there is nothing fair to compare with, in one plain sentence. */
  noVerdictWhy?: string;
  /** Part-of-game accuracy skills: the player's moves behind the value (n counts games). */
  moves?: number;
}
export type Verdict = 'strong' | 'ok' | 'needs_work';
export interface Yardstick {
  /** peers: the players the player faced, in the same games. even: 50, by definition. self: the player's own other games. */
  kind: 'peers' | 'even' | 'self';
  label: string;                // "The players you face", "An even result", "Other games"
  value: number | null;
  n: number;
  /** The gap needed for Strong or Needs work, in the skill's own points. */
  margin?: number;
}
export interface Umbrella { id: string; name: string; skills: SkillScore[]; }
export interface Headline {
  games: number;
  accuracy: number | null;
  /** Per game: small slips, mistakes, big mistakes, and misses (a forced mate or a gift from the opponent let go). */
  mistakesPerGame: { inaccuracy: number; mistake: number; blunder: number; miss: number };
  lossPerGame: number;          // winning-chance points lost per game
  unpunishedShare: number | null;   // 0..100
}
export interface Matrix { speed: ProfileSpeed; gamesUsed: number; headline: Headline; umbrellas: Umbrella[]; }
export interface Leak {
  cause: LeakCause;
  name: string;
  help: string;
  costPerGame: number;
  share: number;                // 0..100 of all cost
  n: number;
  exampleEventIds: string[];
}
export interface OpeningRow {
  /** games and won / drew / lost: every counted game of the speed, analysed or not. */
  family: string; color: Color; games: number; wins: number; draws: number; losses: number;
  winAtMove12: number | null;
  /** The games behind winAtMove12: analysed, and not over before move 12. */
  analysed: number;
}
export interface WeeklyEvaluation {
  weekId: string;               // "2026-W47"
  from: number;                 // Monday 00:00 local time, ms epoch
  to: number;                   // the next Monday 00:00
  games: number;
  thin: boolean;                // fewer than WEEK_THIN_GAMES games
  matrix: Matrix;               // this week's games only, no recency weights
  leaks: Leak[];
  rating: { blitz?: { start: number; end: number }; rapid?: { start: number; end: number } };
  changes: { skillId: string; name: string; from: number; to: number; unit: ScoreUnit; higherIsBetter: boolean }[];
  focus: { cause: LeakCause; name: string; reason: string }[];   // up to 3
  /** The week's costliest weak spot that has a pattern to see, when its games are counted by the current rules. */
  topSpot?: SpotId;
}
export interface RatingPoint { t: number; rating: number; }
/** A stop on the straight line from the rating a goal started at to the goal. */
export interface Checkpoint { label: string; date: number; rating: number; }

/**
 * What one game's analysis took and used (core/runner.ts). Real numbers, saved with the analysis, so the time
 * estimates (engine/timing.ts) learn this computer's pace.
 */
export interface AnalysisTiming {
  /** Engine time the game took: the sum of its searches, in ms. Waiting (the hourly rest, a pause) is not counted. */
  ms: number;
  /** The game's positions (its moves + 1): what estimates scale by. */
  positions: number;
  /** Searches made: the first look at every position, the deep looks and any extra checks. */
  searches: number;
  engine: 'lite' | 'full';
  strength: 'fast' | 'standard' | 'deep' | 'maximum';
  /** Nodes of the first look and of the deep look. */
  nodes: [number, number];
  /** Lines of the first look and of the deep look. */
  lines: [number, number];
  /** Engines running at the same time in the run (each slows the others a little). */
  engines: number;
}
