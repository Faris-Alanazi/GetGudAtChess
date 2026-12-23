// The framework: three questions before every move, always in the same order, each ending with a "Safe?" line.
// One list for the whole app (the panel beside the board while training and playing), short enough to hold in the head.
//   1 Threat?  What can they do to me?   Check, Take, Attack, Against my move (their tricks against the move I want)
//   2 Chance?  What can I do to them?    First: Check, Take, Attack (forcing moves first)
//   3 Better?  Is there a better move? Compare two.   Improve my worst piece (nothing forcing: castle, take space,
//              trade when ahead, keep their pieces out)
// The words are the app's own: "take", never "capture" (the board, the panel and the cards all say Check, Take, Attack), and "I" and "my"
// (the player asks them of himself), and each line stays within seven words so it can be held in the head (the
// longer sentences are the words under each question). Threat? and Chance? mirror each other ("What can they do to
// me?" / "What can I do to them?"). Threat? names the tricks against the move he wants to play, because a natural
// take-back that runs into a fork is the threat a player misses most (for example 4...Nxe4 5.Nxe4 d5).
// "Safe?" is not a step: every step ends with it. It is the Threat? question asked about my own move, before I let go
// of the piece. A move that was not safe keeps its question and gets the shield tag. The order is the one chess
// teachers give: the other side's idea first, then forcing moves (checks before captures before threats), then
// improving the worst-placed piece.
import { Chess, type Square } from 'chess.js';
import type { CheckKind, LeakCause, SpotId } from '../contracts/types';
import type { RushTheme } from '../rush/types';

export type LineId = 'threat' | 'chance' | 'better';
export type LineTone = 'red' | 'blue' | 'green';

export interface FrameworkLine {
  id: LineId;
  n: number;
  name: string;
  /** The question as one line of text, after its name: "What can they do to me? ...". */
  question: string;
  /** What the panel says under the name, before the words: the question, a lead-in, or nothing. */
  ask: string;
  /** What to look for, in the order to look. */
  words: string[];
  /** The colour of its dot: the same colours the board uses for what can be taken. */
  tone: LineTone;
}

export const FRAMEWORK: FrameworkLine[] = [
  { id: 'threat', n: 1, name: 'Threat?', question: 'What can they do to me?', ask: 'What can they do to me?', words: ['Check', 'Take', 'Attack', 'Against my move'], tone: 'red' },
  { id: 'chance', n: 2, name: 'Chance?', question: 'What can I do to them?', ask: 'What can I do to them? First:', words: ['Check', 'Take', 'Attack'], tone: 'blue' },
  {
    id: 'better', n: 3, name: 'Better?', question: 'Is there a better move? Compare two.', ask: 'Compare two. Improve my worst piece:',
    words: ['Castle', 'Take space', 'Trade when ahead', 'Keep their pieces out'], tone: 'green',
  },
];

export const FRAMEWORK_TITLE = 'Before every move';

/** The app's colours for the questions: Threat? red (bad), Chance? blue (info), Better? green (good). */
export const LINE_COLOR: Record<LineTone, string> = { red: 'var(--color-bad)', blue: 'var(--color-info)', green: 'var(--color-good)' };

/** The name of the line that ends every step. */
export const SAFE_NAME = 'Safe?';
/** The one Safe? sentence: every screen and the coach use this constant, never their own words. */
export const SAFE_QUESTION = `${SAFE_NAME} After my move, can they check, take or attack?`;
/** The question that catches a mistake, word for word as beside every board. */
export function questionWords(q: { line: LineId; safe: boolean }): string {
  const line = FRAMEWORK.find((l) => l.id === q.line)!;
  return q.safe ? SAFE_QUESTION : `${line.name} ${line.question}`;
}
/** Why Safe? sits under Threat?, said once (the Train page, the shield's tooltip). */
export const SAFE_WHY = 'Safe? is the Threat? question asked about your own move. Ask it before you let go of the piece, whichever step found the move.';

/** The broad kinds of a move that was not safe itself (used when its precise weak spot is not known). */
export const UNSAFE_CAUSES: LeakCause[] = ['hung_piece', 'walked_into_tactic', 'allowed_mate'];
export const isUnsafeCause = (c: LeakCause): boolean => UNSAFE_CAUSES.includes(c);

/** The measured question "after my move, is it safe?" (saved as my_move_safe): Safe?, under Threat?. */
export const isUnsafeCheck = (k: CheckKind | null | undefined): boolean => k === 'my_move_safe';

/** The line of a measured question; null for anything else. "My move safe" is the Threat? question about my own move. */
export function lineOfCheck(k: CheckKind | null | undefined): LineId | null {
  if (k === 'their_move' || k === 'my_move_safe') return 'threat';
  if (k === 'forcing') return 'chance';
  return null;
}

/**
 * The question of a weak spot, from the first word of its saved id, and its shield. The ids are saved in the
 * player's games and drills and never change: "safe." is now Threat? with the shield (the move itself was not safe).
 */
const SPOT_GROUP: Record<string, { line: LineId; shield: boolean }> = {
  threat: { line: 'threat', shield: false },
  safe: { line: 'threat', shield: true },
  chance: { line: 'chance', shield: false },
  better: { line: 'better', shield: false },
};

export function groupOfSpot(id: SpotId): { line: LineId; shield: boolean } {
  return SPOT_GROUP[id.slice(0, id.indexOf('.'))];
}

/** A costly move of the player's own: its broad kind, and its precise weak spot once the game has been recounted. */
export interface Costly { cause?: LeakCause; spot?: SpotId }

/** Weak spots with no single question to ask before the move: endgames and won games let slip. */
const NO_QUESTION: SpotId[] = ['better.endgame', 'better.winning'];

/**
 * The question for a costly move before the better move is known, and whether the move itself was not safe.
 * The precise weak spot decides when the move has one, the broad kind only when it has none, so the Game report,
 * the weak spots and the panel always agree.
 */
export function groupOf(m: Costly): { line: LineId | null; unsafe: boolean } {
  if (m.spot) {
    const g = groupOfSpot(m.spot);
    if (g) return { line: NO_QUESTION.includes(m.spot) ? null : g.line, unsafe: g.shield };
  }
  if (!m.cause) return { line: null, unsafe: false };
  if (isUnsafeCause(m.cause) || m.cause === 'missed_threat') return { line: 'threat', unsafe: isUnsafeCause(m.cause) };
  if (m.cause === 'missed_shot') return { line: 'chance', unsafe: false };
  if (m.cause === 'quiet_mistake' || m.cause === 'opening_slip') return { line: 'better', unsafe: false };
  return { line: null, unsafe: false };
}

/**
 * One question as a line of text: "Threat? What can they do to me? ...", "Chance? What can I do to them? ...".
 * `short`: only its name ("Chance?"), for a screen where the list is open and shows the words already.
 */
export function askLine(id: LineId, short = false): string {
  const line = FRAMEWORK.find((l) => l.id === id)!;
  return short ? line.name : `${line.name} ${line.question}`;
}

/** The question that finds a move, the words of that line the move itself shows, and `safe`: the move played was not safe. */
export interface Finder { line: LineId; words: string[]; safe?: boolean }

/**
 * What a move is on the board: a capture, a check, and whether it attacks something new. Null when it cannot be
 * played. A new attack: after the move one of the mover's pieces attacks a piece or pawn of the other side (not
 * the king: that is a check) that it did not attack before. The piece that moved counts as the same piece, so a
 * rook that slides along a file it already aimed down attacks nothing new; a piece that steps out of the way of
 * another one does.
 */
function moveFacts(fen: string, uci: string): { take: boolean; check: boolean; attack: boolean } | null {
  try {
    const before = new Chess(fen);
    const after = new Chess(fen);
    const m = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    let attack = false;
    for (const row of after.board()) {
      for (const piece of row) {
        if (!piece || piece.color === m.color || piece.type === 'k') continue;
        const was = new Set<Square>(before.attackers(piece.square, m.color));
        if (after.attackers(piece.square, m.color).some((a) => !was.has(a === m.to ? m.from : a))) attack = true;
      }
    }
    return { take: !!m.captured, check: after.inCheck(), attack };
  } catch {
    return null;
  }
}

/** The kinds of puzzle whose point is an attack on a piece. */
const ATTACK_THEMES: RushTheme[] = ['fork', 'pin', 'skewer', 'discovered', 'hanging', 'trapped', 'removeDefender'];

/** What a puzzle is about, from its kinds: stopping their threat comes first; undefined when the kinds do not say. */
export function kindOfThemes(themes: RushTheme[]): 'defence' | 'attack' | undefined {
  if (themes.includes('defence')) return 'defence';
  return themes.some((t) => ATTACK_THEMES.includes(t)) ? 'attack' : undefined;
}

/**
 * Which question finds the better move `uci`. Only facts decide it; the first rule that fits wins:
 * - a puzzle about stopping their threat (`kind: 'defence'`), or a threat the player missed: Threat?;
 * - the move checks or takes: Chance?, with Check and Take;
 * - a calm move that attacks something new, in a puzzle about attacking (fork, pin and the like: `kind: 'attack'`)
 *   or after a missed win: Chance?, Attack;
 * - a missed win whose first move is quiet: Chance?;
 * - any other costly move of the player's own: Better?. A puzzle with no known idea names nothing.
 * `safe` is set when the move the player played was not safe (groupOf): the lit row's shield is marked too.
 */
export function finderOf(fen: string, uci: string, about: { kind?: 'defence' | 'attack' } & Costly): Finder | null {
  const facts = moveFacts(fen, uci);
  if (!facts) return null;
  const words = [...(facts.check ? ['Check'] : []), ...(facts.take ? ['Take'] : [])];
  const calmAttack = !words.length && facts.attack;
  const g = groupOf(about);
  const own = about.cause !== undefined || about.spot !== undefined;
  const safe = g.unsafe ? { safe: true } : {};
  if (about.kind === 'defence' || (g.line === 'threat' && !g.unsafe)) return { line: 'threat', words: [] };
  if (words.length) return { line: 'chance', words, ...safe };
  if (calmAttack && (about.kind === 'attack' || g.line === 'chance')) return { line: 'chance', words: ['Attack'], ...safe };
  if (g.line === 'chance') return { line: 'chance', words: [], ...safe };
  return own ? { line: 'better', words: [], ...safe } : null;
}
