// The game with the coach (once called "Safety net"): the player plays the bot, and the coach stops the game only when a
// move is a mistake, with the question that would have caught it. Pure decisions: no engine and no network. The engine's
// facts about each move come from the app's own server (/api/play/facts), what the coach says from coach/brain.
import type { CheckAttempt, CheckKind, SpotId } from '../../contracts/types';
import { BIG_MISTAKE_LOSS, MISTAKE_LOSS } from '../../contracts/config';
import type { LessonMoment } from '../../coach/brain/moments';
import { sanToWords, type MoveFacts, type SlipTheme } from '../../coach/protocol';
import { forcingWins, moveDanger } from '../../core/checks';
import { uciToSan } from '../../core/board';
import { isUnsafeCheck, lineOfCheck, type LineId } from '../../framework/lines';

/**
 * The part of the routine that would have caught each kind of slip (null: no simple question catches it).
 * A hung piece and allowing checkmate are moves that were not safe: "Safe?" before letting go of the piece.
 */
export const QUESTION_FOR_THEME: Record<SlipTheme, CheckKind | null> = {
  hung_piece: 'my_move_safe',
  missed_threat: 'their_move',
  allowed_mate: 'my_move_safe',
  missed_shot: 'forcing',
  quiet_mistake: null,
};

/** The question that catches the slip as the coach explains it (core/why.ts): it sees forks, traps and opened lines too. */
const questionOfMoment = (m: LessonMoment | null): CheckKind | null => (!m || !m.ask ? null
  : m.kind === 'unsafe' ? 'my_move_safe' : m.kind === 'threat' ? 'their_move' : m.kind === 'chance' ? 'forcing' : null);

export type StopCall = { stop: false } | { stop: true; question: CheckKind | null };

/**
 * Does this move stop the player? Only a mistake (10 points or more) whose slip has a question,
 * or a quiet mistake of 20 points or more. Decided games need no rule of their own: the winning-chance
 * scale is flat there, so moves rarely lose 10 points. `m`: the move as the coach explains it.
 */
export function stopFor(f: MoveFacts, m: LessonMoment | null = null): StopCall {
  if (f.loss < MISTAKE_LOSS) return { stop: false };
  const q = questionOfMoment(m) ?? (f.theme ? QUESTION_FOR_THEME[f.theme] : null);
  if (q) return { stop: true, question: q };
  if (f.loss >= BIG_MISTAKE_LOSS) return { stop: true, question: null };
  return { stop: false };
}

export interface NetMemory {
  /** The position the player was stopped in: how many stopping slips there so far, and the question named. */
  retry: { fenBefore: string; tries: number; question: CheckKind | null } | null;
}

export const freshNet = (): NetMemory => ({ retry: null });

export type NetDecision =
  /** First stop in this position: "Stop. Look again." and the question. No answer yet. */
  | { kind: 'stop'; question: CheckKind | null; facts: MoveFacts }
  /** The player took it back and slipped again: the app takes the try back and draws the answer. */
  | { kind: 'answer'; question: CheckKind | null; facts: MoveFacts }
  /** The player took a slip back and found a move that holds. */
  | { kind: 'fixed'; facts: MoveFacts }
  /** A great or brilliant move: badge and one line of praise. */
  | { kind: 'special'; facts: MoveFacts }
  /** Nothing to say: the bot answers. */
  | { kind: 'go' };

/** What happens after one of the player's moves. Returns the new memory too (the input is not changed). */
export function netAfterMove(mem: NetMemory, f: MoveFacts, m: LessonMoment | null = null): { decision: NetDecision; mem: NetMemory } {
  const s = stopFor(f, m);
  const retry = mem.retry && mem.retry.fenBefore === f.fenBefore ? mem.retry : null;
  if (retry) {
    if (s.stop) {
      const tries = retry.tries + 1;
      const next = { retry: { ...retry, tries } };
      // The answer is shown once; after that the player plays on and is not stopped again in this position.
      if (tries === 2) return { decision: { kind: 'answer', question: s.question ?? retry.question, facts: f }, mem: next };
      return { decision: { kind: 'go' }, mem: next };
    }
    if (f.loss < MISTAKE_LOSS) return { decision: { kind: 'fixed', facts: f }, mem: { retry: null } };
    return { decision: { kind: 'go' }, mem: { retry: null } };
  }
  if (s.stop) return { decision: { kind: 'stop', question: s.question, facts: f }, mem: { retry: { fenBefore: f.fenBefore, tries: 1, question: s.question } } };
  if (f.special) return { decision: { kind: 'special', facts: f }, mem: { retry: null } };
  return { decision: { kind: 'go' }, mem: { retry: null } };
}

/** The reply that punishes the player's move: the engine's, or (from an older server) the board's own capture or mate. */
export function punishOf(f: MoveFacts): { uci: string; san: string } | null {
  if (f.punishUci) return { uci: f.punishUci, san: f.punishSan ?? uciToSan(f.fenAfter, f.punishUci) ?? f.punishUci };
  const d = moveDanger(f.fenBefore, f.uci);
  return d ? { uci: d.uci, san: d.san } : null;
}

/** The answer in words, naming the arrows: "A better move was knight to f3 (green arrow). Your move let them play ..." */
export function answerText(f: MoveFacts): string {
  const parts: string[] = [];
  if (f.bestSan) parts.push(`A better move was ${sanToWords(f.bestSan)} (green arrow).`);
  const p = punishOf(f);
  if (p) parts.push(`Your move let them play ${sanToWords(p.san)} (red arrow).`);
  return parts.join(' ') || 'Look for a move that keeps your pieces safe.';
}

/** The player played the one clearly winning move (the same rule the server uses for a missed shot). */
export function foundShot(f: MoveFacts): boolean {
  return !!f.bestUci && f.uci === f.bestUci && forcingWins(f.fenBefore).includes(f.bestUci);
}

/** The saved record for one stop: the question that would have caught it, answered wrong. Never timed. */
export function stopAttempt(gameId: string, f: MoveFacts, question: CheckKind, ms: number, at: number): CheckAttempt {
  return {
    id: `${gameId}:${f.ply}:${question}:${at}`, at, kind: question, source: 'practice_game', fen: f.fenBefore,
    correct: false, ms: Math.round(ms), gameId, untimed: true,
  };
}

/** The saved record when the player found the clearly winning move. Never timed. */
export function shotAttempt(gameId: string, f: MoveFacts, ms: number, at: number): CheckAttempt {
  return {
    id: `${gameId}:${f.ply}:forcing:${at}`, at, kind: 'forcing', source: 'practice_game', fen: f.fenBefore,
    correct: true, ms: Math.round(ms), gameId, untimed: true,
  };
}

/** The records for one move: one per stop or answer (when it names a question), one for a found winning move. */
export function attemptsFor(
  gameId: string, decision: NetDecision, f: MoveFacts, ms: number, at: number,
): CheckAttempt[] {
  const out: CheckAttempt[] = [];
  if ((decision.kind === 'stop' || decision.kind === 'answer') && decision.question) {
    out.push(stopAttempt(gameId, f, decision.question, ms, at));
  }
  if (foundShot(f)) out.push(shotAttempt(gameId, f, ms, at));
  return out;
}

/** One stop in the game, for the summary at the end. `spot`: the kind of mistake, to practise it. `shown`: the coach told him the better move. */
export interface StopRecord { fenBefore: string; question: CheckKind | null; fixed: boolean; spot?: SpotId; shown?: boolean }

export interface NetSummary {
  stops: number;
  /** He found a move that holds himself. */
  fixed: number;
  /** The coach had to show him the better move. */
  shown: number;
  /**
   * Stops per question of the list, in its order, then the big mistakes with no simple question (null). `unsafe`:
   * how many of them were moves that were not safe (the shield tag "Safe?"). There is never a Safe? row of its own.
   */
  byLine: { line: LineId | null; count: number; unsafe: number }[];
  /** The question that stopped the player most (to practise), or null. */
  topLine: LineId | null;
}

/** "once", "twice", "3 times". */
export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What came after the stops, in a sentence or two: he found a better move every time, some of the time or never, and was shown one. */
export function foundAfter({ stops, fixed, shown = 0 }: Pick<NetSummary, 'stops' | 'fixed'> & Partial<Pick<NetSummary, 'shown'>>): string {
  if (fixed >= stops) return `You found a better move ${stops === 1 ? 'after it' : 'every time'}.`;
  const told = shown > 0 ? ` The coach showed it to you${stops === 1 ? '' : ` ${times(shown)}`}.` : '';
  if (fixed > 0) return `You found a better move after ${fixed === 1 ? 'one' : fixed} of them.${told}`;
  return `You did not find a better move after ${stops === 1 ? 'it' : stops === 2 ? 'either of them' : 'any of them'}.${told}`;
}

/** His next move in a stopped position holds: found by himself, unless the coach had told him the move. */
export const holdsNow = (stops: StopRecord[], fenBefore: string): StopRecord[] => stops.map((x) => (x.fenBefore === fenBefore ? { ...x, fixed: !x.shown } : x));
/** The coach has told him the better move in this position. */
export const shownNow = (stops: StopRecord[], fenBefore: string): StopRecord[] => stops.map((x) => (x.fenBefore === fenBefore ? { ...x, shown: true } : x));

/** Stops counted once per position; "fixed" when the player found a move that holds after the stop. */
export function summarise(stops: StopRecord[]): NetSummary {
  const lines: (LineId | null)[] = ['threat', 'chance', 'better', null];
  const byLine = lines
    .map((line) => {
      const mine = stops.filter((s) => lineOfCheck(s.question) === line);
      return { line, count: mine.length, unsafe: mine.filter((s) => isUnsafeCheck(s.question)).length };
    })
    .filter((r) => r.count > 0);
  const topLine = [...byLine].filter((r) => r.line).sort((a, b) => b.count - a.count)[0]?.line ?? null;
  return { stops: stops.length, fixed: stops.filter((s) => s.fixed).length, shown: stops.filter((s) => s.shown).length, byLine, topLine };
}
