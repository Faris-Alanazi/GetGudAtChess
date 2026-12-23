// The "Game report" of one game: accuracy for both players, the six kinds of move that matter, one plain sentence
// about how the game went, the move where it turned, and the player's costliest weak spot. A lost game has the one
// reason it was lost as its headline (eval/losses.ts, the same as on Progress), and then the move and the lesson are
// about that reason too: one game, one story.

import type { GameAnalysis, GameRecord, LedgerEvent, Phase, Result, SpotId, Termination } from '../../contracts/types';
import { MIN_PHASE_MOVES } from '../../contracts/config';
import { isCounted } from '../../core/opponent';
import { specialsOf } from '../../core/special';
import { accuracySums } from '../../core/win';
import { longestThink, type LongThink } from '../../eval/longThink';
import { whyLost } from '../../eval/losses';
import { lossMove, lossStory } from '../../eval/lossWords';
import { SPOTS, isSpotId } from '../../eval/spots';
import { markInfo } from '../board/labels';
import { numberingOf, type Numbering } from './numbering';

/** A game from the usual start: its steps and its own plies are the same numbers. */
const FROM_THE_START = numberingOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

export type ReportKind = 'brilliant' | 'great' | 'book' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';
/** The six kinds of the short view. */
export const REPORT_KINDS: ReportKind[] = ['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'];
/** Every kind, for the full list: each move of a side is in exactly one of them. */
export const ALL_KINDS: ReportKind[] = ['brilliant', 'great', 'book', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
export interface SideReport {
  /** The app's own accuracy for this side, 0 to 100, or null when it is not known. */
  accuracy: number | null;
  /** chess.com's accuracy for this side, when the game came with one. */
  chessCom: number | null;
  /** Where the moves of each kind are (all ten): ply numbers, in game order. The count is the list's length. */
  plies: Record<ReportKind, number[]>;
}
export interface GameReport {
  you: SideReport;
  them: SideReport;
  /** A lost game: the one reason it was lost ("You were winning and it got away"). Null for any other game. */
  head: string | null;
  /** One plain sentence about how the game went; under a headline, the move that decided it and what it cost. */
  story: string;
  /** The move where the game turned, when one stands out. A lost game: the move of its reason, when `lesson` does not lead there already. */
  turn: { ply: number; byYou: boolean; moveNumber: number } | null;
  /**
   * The player's costliest weak spot in this game, when there is one: "Allowing a fork". A lost game: the weak spot of
   * the move that decided it. `aside`: no move decided it (the clock, he gave up), so this is only its costliest move.
   */
  lesson: { ply: number; moveNumber: number; spot: SpotId; name: string; aside?: true } | null;
  /** His longest think, when it went to a move where several moves were equally good (eval/longThink.ts). */
  think: LongThink | null;
}

const OUTCOME: Record<Result, 'won' | 'lost' | 'draw'> = { win: 'won', loss: 'lost', draw: 'draw' };

/** How the game ended, in the few kinds the story speaks of. */
function endingOf(t: Termination): Ending {
  if (t === 'checkmate') return 'checkmate';
  if (t === 'resignation') return 'resign';
  if (t === 'timeout') return 'time';
  if (t === 'abandoned') return 'left';
  return 'other';
}

const emptyPlies = (): Record<ReportKind, number[]> => Object.fromEntries(ALL_KINDS.map((k) => [k, []])) as unknown as Record<ReportKind, number[]>;
const isReportKind = (k: string | undefined): k is ReportKind => !!k && (ALL_KINDS as string[]).includes(k);

/**
 * The player's winning chance at the start and after every move, the same numbers as the page's
 * "Your winning chance": the mover's chance after the move, turned round when the opponent moved.
 */
export function chancesOf(analysis: GameAnalysis): number[] {
  const recs = [...analysis.moves].sort((a, b) => a.ply - b.ply);
  if (!recs.length) return [];
  const first = recs[0];
  return [
    first.isPlayer ? first.winBefore : 100 - first.winBefore,
    ...recs.map((r) => (r.isPlayer ? r.winAfter : 100 - r.winAfter)),
  ];
}

/**
 * The report of one game. `book` is the page's own list of known opening moves (followBook, one entry per move):
 * a book move is shown as "Book" in the move list, so it is counted under Book only. Without the list, Book stays
 * empty and those moves keep their engine mark. `numbering`: the game's own move numbers (./numbering.ts), for a game
 * that began from a set-up position; every ply in the report is the game's own.
 */
export function gameReport(game: GameRecord, analysis: GameAnalysis, book?: readonly { book: boolean }[], numbering: Numbering = FROM_THE_START): GameReport {
  // the marks, the same way the move list picks them (ui/board/labels.ts markInfo)
  const specials = specialsOf(analysis);
  const you = emptyPlies();
  const them = emptyPlies();
  for (const r of [...analysis.moves].sort((a, b) => a.ply - b.ply)) {
    const kind = markInfo(r.label, specials.get(r.ply), !!book?.[numbering.stepOf(r.ply) - 1]?.book)?.key;
    if (isReportKind(kind)) (r.isPlayer ? you : them)[kind].push(r.ply);
  }

  // a side with no move that has a usable score has no accuracy ("–"), not 0
  const scored = (who: 'player' | 'opponent') => accuracySums(analysis.moves, who).weights > 0;
  const mine = scored('player') ? analysis.summary?.accuracy ?? null : null;
  // the opponent's accuracy is only read when the game was counted with the current rules (both sides)
  const theirs = isCounted(analysis) && scored('opponent') ? analysis.opponent!.summary.accuracy : null;

  return {
    you: { accuracy: mine, chessCom: game.chesscomAccuracy?.player ?? null, plies: you },
    them: { accuracy: theirs ?? null, chessCom: game.chesscomAccuracy?.opponent ?? null, plies: them },
    ...toldAs(game, analysis, numbering),
    think: longestThink(game, analysis),
  };
}

/** The player's costliest weak spot: highest cost, the earliest on a tie; a cost without a kind has no name. */
function costliest(ledger: LedgerEvent[]): LedgerEvent | undefined {
  let worst: LedgerEvent | undefined;
  for (const e of ledger) {
    if (!e.spot || !isSpotId(e.spot)) continue;
    if (!worst || e.cost > worst.cost || (e.cost === worst.cost && e.ply < worst.ply)) worst = e;
  }
  return worst;
}
const lessonOf = (e: LedgerEvent | undefined): GameReport['lesson'] =>
  e?.spot && isSpotId(e.spot) ? { ply: e.ply, moveNumber: Math.ceil(e.ply / 2), spot: e.spot, name: SPOTS[e.spot].name } : null;

/** How the game is told: a lost game by its one reason, any other by the player's winning chance over the game. */
function toldAs(game: GameRecord, analysis: GameAnalysis, numbering: Numbering): Pick<GameReport, 'head' | 'story' | 'turn' | 'lesson'> {
  const worst = lessonOf(costliest(analysis.ledger));
  const why = whyLost(game, analysis);
  if (!why) {
    const chances = chancesOf(analysis);
    return {
      head: null,
      story: storyOf(OUTCOME[game.result], endingOf(game.termination), chances),
      turn: turningPoint(chances, game.playerColor === 'white', numbering),
      lesson: worst,
    };
  }
  const { head, text } = lossStory(why);
  const move = lossMove(why);
  if (!move) return { head, story: text, turn: null, lesson: worst && { ...worst, aside: true } };
  const lesson = lessonOf(move.event);
  return { head, story: text, turn: lesson ? null : { ply: move.ply, byYou: true, moveNumber: Math.ceil(move.ply / 2) }, lesson };
}

export type Ending = 'checkmate' | 'resign' | 'time' | 'left' | 'other';

const WON_END: Record<Ending, string> = {
  checkmate: ' by checkmate', resign: ' when they resigned', time: ' on time', left: ' when they left the game', other: '',
};
const LOST_END: Record<Ending, string> = { checkmate: ' by checkmate', time: ' on time', resign: '', left: '', other: '' };

/** One plain sentence about how the game went, from the player's winning chance over the game. */
export function storyOf(outcome: 'won' | 'lost' | 'draw', ending: Ending, chances: number[]): string {
  const low = chances.length ? Math.min(...chances) : 50;
  const high = chances.length ? Math.max(...chances) : 50;
  if (outcome === 'won') {
    const end = WON_END[ending];
    if (low <= 25) return `You turned a lost position around and won${end}.`;
    if (low >= 40) return `You stayed ahead or level all game and won${end}.`;
    return `A back-and-forth game that you won${end}.`;
  }
  if (outcome === 'lost') {
    const end = LOST_END[ending];
    if (high >= 75) return `You were winning, then let it slip and lost${end}.`;
    if (high <= 60) return `You were behind most of the game and lost${end}.`;
    return `A back-and-forth game that you lost${end}.`;
  }
  if (high >= 75) return 'You were winning, but it ended in a draw.';
  if (low <= 25) return 'You saved a draw from a lost position.';
  return 'An even game that ended in a draw.';
}

/** The smallest swing in winning chance that counts as the game turning. */
const TURN_MIN = 20;

/**
 * The move where the game turned: the one that moved the player's winning chance the most, when that is at
 * least 20 points. On a tie the earliest. `chances` has one entry per step of the game (0 = the start); the move is
 * given by the game's own ply (odd plies are White's), so a game from a set-up position names its real move.
 */
export function turningPoint(chances: number[], youAreWhite: boolean, numbering: Numbering = FROM_THE_START): { ply: number; byYou: boolean; moveNumber: number } | null {
  let best = 0;
  let size = 0;
  for (let p = 1; p < chances.length; p++) {
    const swing = Math.abs(chances[p] - chances[p - 1]);
    if (swing > size) { best = p; size = swing; }
  }
  if (best === 0 || size < TURN_MIN) return null;
  const ply = numbering.gamePly(best);
  const whiteMoved = ply % 2 === 1;
  return { ply, byYou: whiteMoved === youAreWhite, moveNumber: Math.ceil(ply / 2) };
}

/** The next move in `plies` after the move on the board, wrapping round to the first; the same move when the list is empty. */
export function nextOf(plies: number[], current: number): number {
  if (!plies.length) return current;
  return plies.find((p) => p > current) ?? plies[0];
}

/** One part of the game: each side's accuracy there (null: no number, or too few moves), and its moves there (0: none or not known). */
export interface PhaseRow { phase: Phase; you: number | null; them: number | null; youMoves: number; themMoves: number }
const PHASE_ORDER: Phase[] = ['opening', 'middlegame', 'endgame'];

/**
 * Accuracy per part of the game for both players, from the saved summaries. A part with fewer than MIN_PHASE_MOVES
 * moves of a side gets no number for that side: from so few moves it is mostly luck. Null when the game is not
 * counted with the current rules yet (its opponent side missing, or the recount still to come), or when neither
 * side has anything in any part.
 */
export function phasesOf(analysis: GameAnalysis): PhaseRow[] | null {
  if (!isCounted(analysis)) return null;
  const mine = analysis.summary?.accuracyByPhase ?? {};
  const theirs = analysis.opponent!.summary?.accuracyByPhase ?? {};
  const myN = analysis.summary?.movesByPhase ?? {};
  const theirN = analysis.opponent!.summary?.movesByPhase ?? {};
  // an unknown count keeps the number
  const shown = (v: number | undefined, n: number | undefined) => (v === undefined || (n !== undefined && n < MIN_PHASE_MOVES) ? null : v);
  const rows = PHASE_ORDER.map((phase) => ({
    phase,
    you: shown(mine[phase], myN[phase]),
    them: shown(theirs[phase], theirN[phase]),
    youMoves: myN[phase] ?? 0,
    themMoves: theirN[phase] ?? 0,
  }));
  return rows.some((r) => r.you !== null || r.them !== null || r.youMoves > 0 || r.themMoves > 0) ? rows : null;
}
