// His answers, checked. He shows a move on the board (what he was afraid of, what he wanted to do next, their reply, a
// better move) and the engine says what is true about it. Nothing here guesses: every sentence stands on an engine line
// and on the material the board shows at its end (why/why.ts `wins`). When that proves nothing, the sentence says less.
import type { PieceSymbol } from 'chess.js';
import { load, nullMoveFen, playUci } from '../../core/board';
import type { EngineLine } from '../../contracts/types';
import { THREAT } from '../../ui/hints/threat';
import { lineLength, other, playLine, swap, WINDOW, winOf, type Side, type Win } from '../../core/line';
import { ABOUT_SAME, after, gainWords, san, wins, winsBack, WHY_NODES, type Look, type PlayedMove } from '../../why/why';
import type { LessonMoment } from './moments';

/** A move of theirs as it is written everywhere in the app: "...Qxf2" for Black, "Qxf2" for White. */
export const writeMove = (fen: string, uci: string): string => {
  const s = san(fen, uci);
  return fen.split(' ')[1] === 'b' ? `...${s}` : s;
};

/** What he was thinking, once it is checked. Counted over all lessons (habits.ts). */
export type Thinking =
  | 'imagined'      // he feared something that was no threat
  | 'half_stopped'  // the threat was real, and his move did not stop it
  | 'other_danger'  // the threat was real and stopped, but the move let something else happen
  | 'hope'          // a real idea, without a look at their reply
  | 'late'          // a real idea he could have played at once
  | 'empty'         // the idea did not work even with a free move
  | 'not_checked'   // "I thought it was safe"
  | 'rushed'        // "I played fast", and the clock had time left
  | 'clock'         // "I played fast", and the clock was nearly out
  | 'no_plan'
  | 'not_seen';     // "I didn't see that", in his own words

/** The reply that shows what is wrong with (or fine about) the move he showed: played on the board after it. */
export interface Answered { uci: string; fen: string }

export interface ShownVerdict {
  /** Not there: the board does not show it clearly enough to count it. */
  thinking?: Thinking;
  say: string;
  /** The position the shown move is played in, the move, and the reply to it: the board plays them. */
  start: string;
  uci: string;
  reply?: Answered;
}

const side = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
const top = async (look: Look, fen: string, nodes: number): Promise<EngineLine | undefined> => (await look(fen, { nodes, multipv: 1 }))[0];
const isMate = (fen: string): boolean => load(fen)?.isCheckmate() ?? false;
const over = (fen: string): boolean => (load(fen)?.moves().length ?? 0) === 0;
const legal = (fen: string, uci: string): boolean => { const c = load(fen); return !!c && !!playUci(c, uci); };

/** Where he shows the move he was afraid of: the position before his move, with them to move. Null when he was in check. */
export const fearBoard = (m: LessonMoment): string | null => nullMoveFen(m.fenBefore);
/** Where he shows what he wanted to do next: after his move, as if they did nothing. Null when his move gave check. */
export const planBoard = (m: LessonMoment): string | null => nullMoveFen(m.fenAfter);

/** "I was afraid of this move." Real when it would cost him THREAT.minGain points or more (or a mate) with him doing nothing. */
export async function judgeFear(m: LessonMoment, uci: string, look: Look, nodes = WHY_NODES): Promise<ShownVerdict | null> {
  const start = fearBoard(m);
  const then = start && after(start, uci);
  if (!start || !then) return null;
  const me = side(m.fenBefore);
  const them = other(me);
  const it = writeMove(start, uci);
  const mine = writeMove(m.fenBefore, m.uci);
  const base = { start, uci };
  if (isMate(then)) return { ...base, ...(await stopped(m, uci, look, nodes, 'mates', `${it} would have been checkmate`)) };
  const r = over(then) ? undefined : await top(look, then, nodes);
  if (!r) return { ...base, thinking: 'imagined', say: `${it} was no threat.` };
  const reply = { uci: r.uci, fen: then };
  const costs = m.winBefore - r.win;
  const mates = r.mate !== undefined && r.mate < 0;
  const won = mates ? null : wins(them, start, [uci, ...r.pv], r, me);
  if (mates || costs >= THREAT.minGain) {
    const what = mates ? `${it} would have led to checkmate` : won ? `${it} would have won ${gainWords(won)}` : `${it} would have hurt you`;
    return { ...base, ...(await stopped(m, uci, look, nodes, mates ? 'mates' : won ? 'wins' : 'hurts', what)) };
  }
  const gain = wins(me, start, [uci, ...r.pv], r, me);
  const rSan = writeMove(then, r.uci);
  if (won) return { ...base, say: `${it} would have won ${gainWords(won)}, but that was a small worry: you answer ${rSan}. There was something bigger on the board.`, reply };
  const say = gain
    ? `${it} was no threat. You answer ${rSan} and win ${gainWords(gain)}.`
    : `${it} was no threat. You answer ${rSan} and nothing is lost.`;
  return { ...base, thinking: 'imagined', say: `${say} You spent ${mine} on something that wasn't there.`, reply };
}

/** What they win in this answer to his move, counted from before it: what he took with it is not forgotten. */
const theirsAfter = (m: LessonMoment, moves: readonly string[]): Win | null =>
  winOf(playLine(m.fenBefore, [m.uci, ...moves], lineLength(WINDOW + 1)), other(side(m.fenBefore)), 1, WINDOW + 1);
/** A knight and a bishop are worth the same: one for the other is no loss. */
const alike = (a: PieceSymbol, b: PieceSymbol): boolean => a === b || (/[nb]/.test(a) && /[nb]/.test(b));

/** The same piece of his falls a little later all the same: the move only put it off (a check in between, a fork that keeps its aim). */
function putOff(m: LessonMoment, uci: string): boolean {
  const to = uci.slice(2, 4);
  const mine = side(m.fenBefore);
  const aim = load(m.fenBefore)?.get(to as never);
  if (!aim || aim.color !== mine) return false;
  const c = load(m.fenAfter);
  for (const [i, u] of m.refutation.slice(0, 7).entries()) {
    const at = c?.get(to as never);
    if (!c || !at || at.color !== mine || at.type !== aim.type) return false;
    if (!playUci(c, u)) return false;
    if (i % 2 === 0 && u.slice(2, 4) === to) {
      // taken at once: that is not "put off", that is "did not stop it"
      if (i === 0) return false;
      // and a piece that is only traded there is not lost
      const win = theirsAfter(m, m.refutation);
      return !!win && [win.pieces, win.later?.pieces ?? {}].some((x) => swap(x).won.some((p) => alike(p, aim.type)));
    }
  }
  return false;
}

/**
 * The threat was real: did his move stop it? It did not when the feared move still mates or still wins something. The score alone
 * proves nothing: it is also down because of what his move missed, or of what else it let them do. Where the board leaves it open,
 * the coach says only that the worry was right.
 */
async function stopped(m: LessonMoment, uci: string, look: Look, nodes: number, threat: 'mates' | 'wins' | 'hurts', what: string): Promise<{ thinking?: Thinking; say: string }> {
  const right = `You were right to worry: ${what}.`;
  const mine = writeMove(m.fenBefore, m.uci);
  const missed = m.kind === 'chance' || m.kind === 'better';
  const cured = { thinking: 'other_danger' as const, say: `${right} And ${mine} did stop it. ${missed ? BETTER : 'The trouble is what else it let them do.'}` };
  const not = { thinking: 'half_stopped' as const, say: `${right} But ${mine} did not stop it.` };
  if (putOff(m, uci)) return { thinking: 'half_stopped', say: `${right} But ${mine} only put it off.` };
  if (!legal(m.fenAfter, uci)) return cured;
  const then = after(m.fenAfter, uci)!;
  if (isMate(then)) return not;
  const r = over(then) ? undefined : await top(look, then, nodes);
  if (!r) return cured;
  if (r.mate !== undefined && r.mate < 0) return not;
  const me = side(m.fenBefore);
  // their best answer is the move he feared: the coach explains it with this line in a moment
  const best = m.refutation[0] === uci;
  if ((best && theirsAfter(m, m.refutation)) || winsBack(other(me), { fen: m.fenBefore, uci: m.uci }, m.fenAfter, [uci, ...r.pv], r, me)) return not;
  if (m.winBefore - r.win < THREAT.minGain) return cured;
  if (threat === 'hurts') return best && !missed ? not : { say: missed ? `${right} ${BETTER}` : right };
  return best && !missed ? { say: right } : cured;
}
const BETTER = 'But you had something better.';

/** "I wanted to play this next." Would it have worked, had they done nothing? And was it possible at once? */
export async function judgePlan(m: LessonMoment, uci: string, look: Look, nodes = WHY_NODES): Promise<ShownVerdict | null> {
  const start = planBoard(m);
  const then = start && after(start, uci);
  if (!start || !then) return null;
  const me = side(m.fenBefore);
  const them = other(me);
  const it = writeMove(start, uci);
  const base = { start, uci };
  const turn = 'But it was their turn first.';
  if (isMate(then)) return { ...base, thinking: 'hope', say: `${it} would have been checkmate, good eye. ${turn}` };
  const r = over(then) ? undefined : await top(look, then, nodes);
  if (!r) return { ...base, thinking: 'empty', say: `${it} would have ended the game without a winner.` };
  const reply = { uci: r.uci, fen: then };
  const mates = r.mate !== undefined && r.mate < 0;
  const won = mates ? null : wins(me, start, [uci, ...r.pv], r, them);
  if (mates || won) {
    const what = mates ? 'would have led to checkmate' : `would have won ${gainWords(won!)}`;
    if (await possibleNow(m, uci, look, nodes)) {
      return { ...base, thinking: 'late', say: `A real idea: ${it} ${what}. And it was there already: you could have played it right away, instead of ${writeMove(m.fenBefore, m.uci)}.` };
    }
    return { ...base, thinking: 'hope', say: `A real idea: ${it} ${what}. ${turn}` };
  }
  const lost = wins(them, start, [uci, ...r.pv], r, them);
  const rSan = writeMove(then, r.uci);
  if (lost) return { ...base, thinking: 'empty', say: `Even with a free move, ${it} does not work: they answer ${rSan} and win ${gainWords(lost)}.`, reply };
  return { ...base, thinking: 'empty', say: `Even with a free move, ${it} wins nothing: they answer ${rSan}.`, reply };
}

/** The same move, played instead of his: about as good as the best one there. */
async function possibleNow(m: LessonMoment, uci: string, look: Look, nodes: number): Promise<boolean> {
  if (uci === m.best.uci) return true;
  const now = after(m.fenBefore, uci);
  if (!now) return false;
  const known = m.lines.find((l) => l.uci === uci);
  const win = known ? known.win : isMate(now) ? 100 : over(now) ? 50 : 100 - ((await top(look, now, nodes))?.win ?? 100);
  return m.winBefore - win < ABOUT_SAME;
}

/** His answer to the question on the board. */
export interface Found {
  /** yes: that is it (or as strong). near: good, but there is more; he may look again. no: it is not. */
  how: 'yes' | 'near' | 'no';
  say: string;
  /** For the board: the position the move is played in, the move, and what answers it. */
  start: string;
  uci: string;
  reply?: Answered;
}

/** The position he looks at while he searches: after his move, before it with them to move, or before it. */
export function askBoard(m: LessonMoment): string {
  if (m.ask === 'reply') return m.fenAfter;
  if (m.ask === 'threat') return nullMoveFen(m.fenBefore) ?? m.fenAfter;
  return m.fenBefore;
}

/** The move that led to this position, when it stands in the moment: in what followed, in the better line, or just before his move. */
export function lastMove(m: LessonMoment, fen: string): PlayedMove | undefined {
  const same = (f: string) => f.split(' ', 2).join(' ') === fen.split(' ', 2).join(' ');
  if (same(m.fenBefore)) return m.prev;
  for (const line of [[m.uci, ...m.refutation], m.best.line]) {
    for (let at: string | null = m.fenBefore, k = 0; at && k < line.length; k++) {
      const next: string | null = after(at, line[k]);
      if (next && same(next)) return { fen: at, uci: line[k] };
      at = next;
    }
  }
  return undefined;
}

/** "What are they threatening?": the take the explanation is about, as a move on that board. Null when it names none. */
function hanging(m: LessonMoment): string | null {
  const attack = m.why.steps[0]?.arrows.find((a) => a.color === 'red');
  if (m.ask !== 'threat' || !attack) return null;
  const plain = attack.from + attack.to;
  return [plain, `${plain}q`].find((u) => legal(askBoard(m), u)) ?? null;
}

/** "What do they play?" and "What are they threatening?": he plays their move. */
async function judgeTheirs(m: LessonMoment, uci: string, look: Look, nodes: number): Promise<Found | null> {
  const start = askBoard(m);
  const then = after(start, uci);
  if (!then) return null;
  const me = side(m.fenBefore);
  const them = other(me);
  const it = writeMove(start, uci);
  const base = { start, uci };
  if (isMate(then)) return { ...base, how: 'yes', say: `${it} is checkmate.` };
  const own = m.ask === 'reply';
  // the strongest thing they have there: saved for their reply, looked up for a threat (their move with him doing nothing)
  const strongest = own ? undefined : await top(look, start, nodes);
  const line = own ? m.refutation : strongest?.pv ?? [];
  const bestLine = uci === line[0] ? line : null;
  const r = over(then) ? undefined : await top(look, then, nodes);
  if (!r) return { ...base, how: 'no', say: `${it} ends the game without a winner.` };
  const costs = m.winBefore - r.win;
  const full = m.winBefore - (strongest ? 100 - strongest.win : m.winAfter);
  const mates = r.mate !== undefined && r.mate < 0;
  // counted like the explanation he hears afterwards: from before his own move, when that took something
  const theyWin = (moves: string[], by: EngineLine, bySide: Side) => winsBack(them, own ? { fen: m.fenBefore, uci: m.uci } : undefined, start, moves, by, bySide);
  const won = mates ? null : theyWin([uci, ...r.pv], r, me) ?? (bestLine ? theyWin(bestLine, { ...r, pv: bestLine.slice(1) }, me) : null);
  const gets = mates ? ' That leads to checkmate.' : won ? ` That wins ${gainWords(won)}.` : '';
  // another way to win just as much is no weaker answer
  const main = won && !bestLine && line.length ? theyWin(line, { uci: line[0], san: '', win: full, pv: line, depth: 0, mate: 1 }, them) : null;
  // what the coach shows as the answer is always right, even where the engine sees a way out of it, or something stronger
  if (bestLine || uci === hanging(m) || mates || costs >= full - 5 || (won && main && won.net >= main.net)) return { ...base, how: 'yes', say: `${it}.${gets}` };
  if (costs >= THREAT.minGain && costs >= full / 2) return { ...base, how: 'yes', say: `${it}.${gets} That hurts too, though they have something even stronger.` };
  const reply = { uci: r.uci, fen: then };
  const rSan = writeMove(then, r.uci);
  if (costs >= 5) return { ...base, how: 'near', say: `${it} is a good move for them, but they have something much stronger.`, reply };
  const gain = wins(me, start, [uci, ...r.pv], r, me);
  return { ...base, how: 'no', say: gain ? `After ${it} you play ${rSan} and win ${gainWords(gain)}.` : `After ${it} you play ${rSan} and nothing is lost.`, reply };
}

/** "Find a better move": he plays his own. */
async function judgeMine(m: LessonMoment, uci: string, look: Look, nodes: number): Promise<Found | null> {
  const start = m.fenBefore;
  const then = after(start, uci);
  if (!then) return null;
  const me = side(start);
  const them = other(me);
  const it = writeMove(start, uci);
  const base = { start, uci };
  if (isMate(then)) return { ...base, how: 'yes', say: `${it} is checkmate.` };
  if (uci === m.uci) return { ...base, how: 'no', say: `${it} is what you played in the game. Look for something else.` };
  if (uci === m.best.uci) return { ...base, how: 'yes', say: `${it}.` };
  const r = over(then) ? undefined : await top(look, then, nodes);
  if (!r) return { ...base, how: 'no', say: `${it} ends the game without a winner.` };
  const known = m.lines.find((l) => l.uci === uci);
  const win = known ? known.win : 100 - r.win;
  const loss = m.winBefore - win;
  if (loss < ABOUT_SAME) return { ...base, how: 'yes', say: `${it} is as good as the engine's own choice, ${writeMove(start, m.best.uci)}.` };
  const reply = { uci: r.uci, fen: then };
  const rSan = writeMove(then, r.uci);
  if (loss < m.cost / 2) return { ...base, how: 'near', say: `${it} is better than what you played, but there is more in this position.` };
  const lost = wins(them, start, [uci, ...r.pv], r, them);
  return { ...base, how: 'no', say: lost ? `After ${it} they play ${rSan} and win ${gainWords(lost)}.` : `${it} is not it: they answer ${rSan}.`, reply };
}

/** Null: the move cannot be played there. */
export function judgeAnswer(m: LessonMoment, uci: string, look: Look, nodes = WHY_NODES): Promise<Found | null> {
  return m.ask === 'move' ? judgeMine(m, uci, look, nodes) : judgeTheirs(m, uci, look, nodes);
}

/** A first hint: the piece to look at. For their move, his piece that falls; for his own, the piece that should move. */
export function hintSquare(m: LessonMoment): string | null {
  if (m.ask === 'move') return m.best.uci.slice(0, 2);
  const marks = m.why.steps.filter((s) => s.where === 'after').flatMap((s) => s.squares.filter((q) => q.color === 'red'));
  return marks[0]?.square ?? m.refutation[0]?.slice(0, 2) ?? null;
}

/** The same, as far as the game's own analysis knows it without another look of the engine. */
export function answerOf(m: LessonMoment): string | null {
  return m.ask === 'move' || m.ask === null ? m.best.uci : m.ask === 'reply' ? m.refutation[0] ?? null : hanging(m);
}

/** The move that answers the question. For their threat: the move that takes what was hanging already. */
export async function solution(m: LessonMoment, look: Look, nodes = WHY_NODES): Promise<string | null> {
  return answerOf(m) ?? (m.ask === 'threat' ? (await top(look, askBoard(m), nodes))?.uci : undefined) ?? null;
}
