// Shapes shared by the coach server (server/coach) and the coach panel (src/coach).
import type { Drill } from '../contracts/types';

export type Brush = 'green' | 'red' | 'blue' | 'yellow';

export interface LineMove { uci: string; san: string; fen: string }

export type CoachAction =
  | { type: 'go_to_move'; ply: number; fen: string }
  | { type: 'show_line'; startFen: string; basePly?: number; title?: string; moves: LineMove[] }
  | {
      type: 'draw';
      arrows: { from: string; to: string; color: Brush }[];
      squares: { square: string; color: Brush; label?: string }[];
      /** The positions the drawing belongs to (the board shown and the coach's line). */
      fens: string[];
    }
  | { type: 'clear_drawings' }
  | {
      type: 'question';
      kind: 'best_move' | 'threat' | 'safe';
      question: string;
      fen: string;
      /** best_move and threat: any of these answers is right (uci). For threat, the move is played by the side NOT to move. */
      acceptedUci?: string[];
      answerSan?: string;
      /** safe: the move being judged and whether it is safe. */
      move?: string;
      safe?: boolean;
    }
  | { type: 'drill_saved'; drill: Drill }
  | { type: 'note_added'; note: CoachNote }
  /** A lesson: what he meant with his own words, as one of the steps his buttons make. `say`: a few words that show he was understood. */
  | { type: 'lesson'; step: LessonStep; say?: string }
  /** An open talk (no board on the page): a position to show beside the words, from one of his games when it has a gameId. */
  | { type: 'position'; fen: string; color: 'white' | 'black'; title: string; gameId?: string; ply?: number; lastMove?: string };

export interface CoachNote {
  id: string;
  gameId: string;
  ply: number;
  topic: string;
  text: string;
  createdAt: number;
  status: 'active' | 'solved' | 'archived';
  sessionId?: string;
}

export interface UsageInfo {
  turnUsd: number;
  sessionUsd: number;
  todayUsd: number;
  capUsd: number;
  contextTokens: number;
  memoryPct: number;
}

/** What one sentence names, drawn by the app's code: arrows for moves, squares for squares. */
export interface SentenceDraw {
  arrows: { from: string; to: string; color: Brush }[];
  squares: { square: string; color: Brush }[];
  /** The positions the drawing belongs to. */
  fens: string[];
  /** When that position is a position of the game: the move it comes after (to take the board there). */
  ply?: number;
}

export type CoachEvent =
  | { type: 'sentence'; id: string; text: string; ply?: number; fen?: string; draw?: SentenceDraw }
  | { type: 'action'; action: CoachAction }
  | { type: 'incident'; kind: string; reason: string; count: number }
  | { type: 'usage'; usage: UsageInfo }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface BoardStateMsg {
  fen: string;
  ply: number;
  inSideLine: boolean;
  sideLine?: string[];
}

// ---------- coached games and positions ----------

/**
 * What a coach session is about: a saved game he asks about (review), a game in progress (play), a position on the analysis
 * board (position), the lesson that goes through a game with him (lesson), or his chess as a whole (talk: the Progress and
 * the Coach page). It is one and the same coach everywhere.
 */
export type CoachMode = 'review' | 'play' | 'position' | 'lesson' | 'talk';

// ---------- the lesson: he answers in his own words ----------

/** The coach's question that is open on the page. Null: nothing is asked just now, and everything may be talked about (unless `hidden`). */
export type LessonOpen = 'mind' | 'show_plan' | 'show_fear' | 'find' | 'test' | null;

/** What he had in mind: the six answers on the page, and two more that only his own words can say. */
export type LessonMind = 'win' | 'fear' | 'safe' | 'fast' | 'none' | 'forgot' | 'unseen' | 'plan';

/** Where the lesson stands when he says something. */
export interface LessonTurn {
  /** The half-move of his mistake in the saved game (1: White's first move). In a game in progress: his last move. */
  ply: number;
  /** Which moment of the lesson this is, counted from 1, and how many there are. */
  i: number;
  of: number;
  style: 'gentle' | 'straight' | 'roast';
  open: LessonOpen;
  /**
   * With `open: null` only: the answer to this moment is not out yet (the lesson has not begun, or his idea was just checked
   * and the question comes next). The coach then gives nothing away.
   */
  hidden?: boolean;
  /**
   * With `open: null` only: he has asked nothing. The page could only say that the engine likes the better move more
   * (MoveWhy.bare), so it asks the coach for the reason; `message` is empty. When the coach finds none, nothing is said.
   */
  reason?: boolean;
  /** The open question in the words on the page. */
  asked?: string;
  /** What was said on the page about this moment, oldest first (at most the last 12 lines). */
  talk: { who: 'coach' | 'you'; text: string }[];
  /** The board he sees now. */
  fen: string;
  /** The wrong moves he tried so far (uci). */
  tries?: string[];
  /** open 'test': the changed position, the move it is about, and the question. */
  test?: { fen: string; uci: string; question: string };
  /**
   * The question that was closed last, and what the coach understood: he may take it back ("no, that's not what I meant").
   * Left out when there is nothing to take back, and when the same words are sent once more with that question open again.
   */
  before?: { open: LessonOpen; asked?: string; took: string };
}

/**
 * What the lesson does with his words. An answer closes the open question:
 *  - mind: what he had in mind; `uci`: the move he had in mind (his next one for a plan, theirs for a worry); `reply`: the
 *    move of theirs that he says he did not see
 *  - show_plan, show_fear, find: `uci`, the move he named
 *  - test: `yes`, does the move work there?
 * Everything else is what a button does. The server has checked every move on the board it belongs to.
 *  - back: that is not what he meant. The page puts the question before (`LessonTurn.before`) back and sends the same words
 *    once more, with that question as `open` and without `before`. Only ever sent when `before` was there.
 *  - takeBack, keep: only in a game that is stopped: his move goes back, or it stands and the game goes on.
 *  - more: one more like it, from another game. repeat: say it again. style: talk to him in another way from now on.
 *  - which: he named a move, but his words fit all of these (uci, one to four): ask him which one. One alone: ask whether he
 *    means it. The question stays open.
 */
export type LessonStep =
  | { do: 'answer'; mind?: LessonMind; uci?: string; reply?: string; yes?: boolean }
  | { do: 'which'; moves: string[] }
  | { do: 'hint' | 'show' | 'skip' | 'next' | 'test' | 'wait' | 'back' | 'more' | 'repeat' | 'takeBack' | 'keep' }
  | { do: 'style'; style: LessonTurn['style'] };

/** The kind of slip, worked out by the app's code from the board (no model). */
export type SlipTheme = 'hung_piece' | 'missed_threat' | 'allowed_mate' | 'missed_shot' | 'quiet_mistake';

/** A coached game in progress: the server replays the moves itself to know the position. */
export interface PlayContext {
  startFen: string;
  /** Every move so far, in UCI ("e2e4"). */
  moves: string[];
  playerColor: 'white' | 'black';
  level: number;
}

/** The engine's facts about the move the player just played (worked out on the server, no model). */
export interface MoveFacts {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  winBefore: number;
  winAfter: number;
  loss: number;
  bestUci?: string;
  bestSan?: string;
  secondWin?: number;
  decided: boolean;
  special: 'great' | 'brilliant' | null;
  theme: SlipTheme | null;
  /** The engine's best reply to the player's move: the move that punishes it (uci and SAN), when there is one. */
  punishUci?: string;
  punishSan?: string;
  /** The engine's lines before the move, best first, and its line after it, starting with their reply: the coach in Play
   *  explains the move with them. Not there in a game paused before 23 Dec 2026. */
  lines?: { uci: string; win: number; pv: string[] }[];
  reply?: string[];
}

/** One row of the past talks with the coach (the Coach page). */
export interface SessionRow {
  id: string;
  mode: CoachMode;
  gameId?: string;
  createdAt: number;
  updatedAt: number;
  costUsd: number;
  incidents: number;
  lines: number;
  /** What he said or asked first; the coach's first line where he said nothing. */
  firstLine?: string;
  summary?: string;
  ended: boolean;
}

/** The longest message to the coach, in letters. He may talk for minutes before he sends it. */
export const MAX_MESSAGE = 4000;
/** The sound the listening service takes, in samples a second; the first is what it likes best. */
export const LISTEN_RATES: readonly number[] = [16_000, 48_000, 44_100, 24_000, 22_050, 8_000];

/** How long Claude thinks before he answers: more of it is slower and costs more. */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface CoachStatus {
  anthropicKey: boolean;
  elevenLabsKey: boolean;
  /** The model he talks to, and the ones he can choose. The short summaries afterwards are always written by the small one. */
  models: { chat: string };
  modelChoices: { chat: string[] };
  effort: Effort;
  effortChoices: Effort[];
  voiceId?: string;
  voiceName?: string;
  dailyCapUsd: number;
  spentTodayUsd: number;
  pricesCheckedOn: string;
}

const PIECE_WORDS: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** "Nf3" -> "knight to f3", "exd5" -> "pawn takes on d5", "O-O" -> "castling short". */
export function sanToWords(san: string): string {
  const check = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
  const s = san.replace(/[+#!?]/g, '');
  if (s === 'O-O') return `castling short${check}`;
  if (s === 'O-O-O') return `castling long${check}`;
  const promo = /=([QRBN])$/.exec(s);
  const body = promo ? s.slice(0, -2) : s;
  const to = body.slice(-2);
  const piece = PIECE_WORDS[body[0]] ?? 'pawn';
  const verb = body.includes('x') ? 'takes on' : 'to';
  const promoText = promo ? `, becomes a ${PIECE_WORDS[promo[1]]}` : '';
  return `${piece} ${verb} ${to}${promoText}${check}`;
}

const SAN_TOKEN = '(?:O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])[+#]?';
const NUMBERED_RE = new RegExp(`\\b(\\d+)\\.(?:\\.\\.|…)?\\s*(${SAN_TOKEN}|[a-h][1-8])(?![A-Za-z0-9-])`, 'g');
const BARE_SAN_RE = new RegExp(`(?<![A-Za-z0-9])(${SAN_TOKEN})(?![A-Za-z0-9-])`, 'g');
/** Castling is the one move that is a verb in words: "play O-O" is "castle short", "White O-O" "White castles short". */
const PLAY_CASTLING = /\b([Pp])lay(s|ed|ing)?\s+(O-O-O|0-0-0|O-O|0-0)(?![A-Za-z0-9-])/g;
const CASTLED: Record<string, string> = { '': 'e', s: 'es', ed: 'ed', ing: 'ing' };
const WHO_CASTLES = /\b(White|Black|[Hh]e|[Ss]he|[Ww]ho|opponent|(to|can|can't|cannot|could|should|will|would|may|might|must|[Yy]ou|[Tt]hey|[Ww]e|I|[Ll]et's|don't|didn't))\s+(O-O-O|0-0-0|O-O|0-0)(?![A-Za-z0-9-])/g;
const sideOf = (token: string) => (token.length > 3 ? 'long' : 'short');

/**
 * Turns any move code in a sentence into words, for showing and speaking:
 * "After 12. Nf3 you are fine." -> "After move 12, knight to f3 you are fine.", "Bxf7+ wins." -> "Bishop takes on f7, check wins."
 */
export function notationToWords(text: string): string {
  let out = text
    .replace(PLAY_CASTLING, (_m, p: string, end: string | undefined, mv: string) => `${p === 'P' ? 'C' : 'c'}astl${CASTLED[end ?? '']} ${sideOf(mv)}`)
    .replace(WHO_CASTLES, (_m, who: string, bare: string | undefined, mv: string) => `${who} ${bare ? 'castle' : 'castles'} ${sideOf(mv)}`);
  out = out.replace(NUMBERED_RE, (_m, n: string, mv: string) => `move ${n}, ${sanToWords(mv.replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O'))}`);
  out = out.replace(BARE_SAN_RE, (mv: string) => sanToWords(mv.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O')));
  if (out !== text && /^[A-Z0-9]/.test(text) && /^[a-z]/.test(out)) out = out[0].toUpperCase() + out.slice(1);
  return out;
}
