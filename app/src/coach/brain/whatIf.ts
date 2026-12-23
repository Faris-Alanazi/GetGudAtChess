// "Test me": once the reason is out, the coach changes one thing on the board (a piece is gone, a pawn is new, the king has
// a way out) and asks whether the move works now. So he has to understand why it failed, not remember that it did. The
// engine decides what is true, and a change whose answer is not clear is never asked. Pure: the engine is handed in.
import type { Color as Turn, PieceSymbol, Square } from 'chess.js';
import type { EngineLine } from '../../contracts/types';
import { load } from '../../core/board';
import { balance, other, type Side } from '../../core/line';
import { after, gainWords, wins, WHY_NODES, type Look } from '../../why/why';
import { writeMove } from './judge';
import { momentId, type LessonMoment } from './moments';
import { castOf, NAME } from './scene';

/** What is asked about the move: does it hold, does it win something, does it end the game. */
export type TestAsk = 'safe' | 'wins' | 'mates';

export interface Change {
  /** The position before the move, with one thing changed. */
  fen: string;
  /** The squares where something changed: lit on the board. */
  squares: string[];
  /** "I took their bishop on g4 off the board." */
  say: string;
}

export interface WhatIf extends Change {
  ask: TestAsk;
  /** The move it is about: his own from the game, or the better one he missed. */
  uci: string;
  /** The right answer. */
  yes: boolean;
  /** Why, once he has answered. */
  why: string;
  /** What answers the move and what follows (uci): for the board, once he has answered. */
  line: string[];
}

export const MAX_TESTS = 3;
/** Losing less than this (in hundredths of a pawn) against the best move is losing nothing; this much, with a pawn or more gone, is losing something. */
const NOTHING = 40;
const SOMETHING = 60;
/** "Safe" is not "best": a move that loses nothing may still miss something better. It is safe when the score says so against
 *  the pieces on the board (this much under them at most), or when the board shows what became of their reply. */
const UNDER = 50;
const STILL_GOOD = 100;
/** Without a mate in sight, but this far ahead, there may be one the engine has not seen yet: nothing is claimed. */
const NEARLY_MATE = 800;

const FILES = 'abcdefgh';
const square = (file: number, rank: number): Square | null => (file >= 0 && file < 8 && rank >= 1 && rank <= 8 ? `${FILES[file]}${rank}` as Square : null);
const fileOf = (s: string): number => FILES.indexOf(s[0]);
const rankOf = (s: string): number => Number(s[1]);
const far = (a: string, b: string): number => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));
const sideOf = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
/** The move without the signs for check and checkmate: those would give the answer away. */
const bare = (fen: string, uci: string): string => writeMove(fen, uci).replace(/[+#]$/, '');

// ---------- the changes ----------

type Edit = [Square, { type: PieceSymbol; color: Turn } | null];

/** The position with something changed; null when it could not be a real one (the side that just moved stands in check). */
export function changed(fen: string, edits: readonly Edit[]): string | null {
  const c = load(fen);
  if (!c) return null;
  try {
    for (const [sq, p] of edits) { if (!p) c.remove(sq); else if (!c.put(p, sq)) return null; }
    const [board, , rights] = c.fen().split(' ');
    const [, turn, , , , full] = fen.split(' ');
    const next = [board, turn, rights, '-', '0', full ?? '1'].join(' ');
    const n = load(next);
    const waits = other(sideOf(next));
    const king = n?.findPiece({ type: 'k', color: waits })[0];
    return n && king && !n.isAttacked(king, other(waits)) ? next : null;
  } catch {
    return null;
  }
}

interface Standing { sq: Square; type: PieceSymbol; color: Side }
const pieces = (fen: string): Standing[] => (load(fen)?.board().flat() ?? []).flatMap((p) => (p ? [{ sq: p.square, type: p.type, color: p.color }] : []));

/** What is asked about this moment; null when the board does not show why the move failed (or would have worked). */
export function askedOf(m: LessonMoment): { ask: TestAsk; uci: string } | null {
  if (!m.ask || m.why.mechanism === 'other' || m.why.how === 'later') return null;
  if (m.kind === 'unsafe' || m.kind === 'threat') return { ask: 'safe', uci: m.uci };
  if (m.kind === 'chance') return { ask: m.why.kind === 'missed_mate' ? 'mates' : 'wins', uci: m.best.uci };
  return null;
}

/** The changes worth trying, the most telling ones first. Whether the move works in them is not known here. */
export function changesFor(m: LessonMoment): Change[] {
  const asked = askedOf(m);
  if (!asked) return [];
  const { ask, uci } = asked;
  const me = sideOf(m.fenBefore), them = other(me);
  const all = pieces(m.fenBefore);
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const then = after(m.fenBefore, uci);
  if (!then) return [];
  const whose = (c: Side) => (c === me ? 'your' : 'their');
  const out: Change[] = [];
  const add = (edits: Edit[], say: string) => {
    const fen = changed(m.fenBefore, edits);
    if (fen && after(fen, uci) && !out.some((x) => x.fen === fen)) out.push({ fen, squares: edits.map((e) => e[0]), say });
  };
  const without = (p: Standing) => add([[p.sq, null]], `I took ${whose(p.color)} ${NAME[p.type]} on ${p.sq} off the board.`);
  const empty = (sq: Square) => !all.some((p) => p.sq === sq) && !load(then)!.get(sq);
  /** A new pawn that guards a square. */
  const guards = (sq: string, side: Side): Square[] => {
    if (all.filter((p) => p.color === side && p.type === 'p').length >= 8) return [];
    const rank = rankOf(sq) + (side === 'w' ? -1 : 1);
    if (rank < 2 || rank > 7) return [];
    return [-1, 1].flatMap((d) => { const q = square(fileOf(sq) + d, rank); return q && empty(q) ? [q] : []; });
  };
  const guarded = (sq: string, side: Side, n: number) => {
    for (const q of guards(sq, side).slice(0, n)) add([[q, { type: 'p', color: side }]], `I gave ${side === me ? 'you' : 'them'} a pawn on ${q}.`);
  };
  /** A pawn beside a king goes one step, so the king has a way out. */
  const wayOut = (side: Side) => {
    const king = all.find((p) => p.type === 'k' && p.color === side)!;
    for (const p of all.filter((x) => x.type === 'p' && x.color === side && far(x.sq, king.sq) === 1)) {
      const q = square(fileOf(p.sq), rankOf(p.sq) + (side === 'w' ? 1 : -1));
      if (q && rankOf(q) > 1 && rankOf(q) < 8 && empty(q)) add([[p.sq, null], [q, { type: 'p', color: side }]], `${side === me ? 'Your' : 'Their'} pawn stands on ${q} now, not on ${p.sq}.`);
    }
  };
  /** Their other pieces, those that also look at the square first, then the nearest: gone, they often change nothing. */
  const others = (sq: string, not: string | undefined, n: number, pawnsToo = false) => {
    const look = new Set<string>(load(then)!.attackers(sq as Square, them));
    all.filter((p) => p.color === them && p.type !== 'k' && p.sq !== not && p.sq !== to && (look.has(p.sq) || pawnsToo || p.type !== 'p'))
      .sort((a, b) => Number(look.has(b.sq)) - Number(look.has(a.sq)) || far(a.sq, sq) - far(b.sq, sq))
      .slice(0, n).forEach(without);
  };

  if (ask === 'safe') {
    const does = m.refutation[0]?.slice(0, 2);
    const falls = castOf(m).square ?? m.refutation[0]?.slice(2, 4) ?? to;
    const doer = all.find((p) => p.sq === does && p.color === them && p.type !== 'k');
    if (doer) without(doer);
    if (m.why.kind === 'allows_mate') wayOut(me);
    others(falls, does, 1);
    if (m.why.kind !== 'allows_mate') guarded(falls, me, 2);
    others(falls, does, 3);
  } else if (ask === 'wins') {
    guarded(to, them, 1);
    others(to, undefined, 1);
    // his own piece behind it: without it the move often no longer works
    all.filter((p) => p.color === me && p.type !== 'k' && p.sq !== from && load(m.fenBefore)!.attackers(to as Square, me).includes(p.sq)).slice(0, 1).forEach(without);
    guarded(to, them, 2);
    others(to, undefined, 3);
  } else {
    const king = all.find((p) => p.type === 'k' && p.color === them)!;
    wayOut(them);
    others(king.sq, undefined, 3, true);
    all.filter((p) => p.color === me && p.type !== 'k' && p.sq !== from && load(m.fenBefore)!.attackers(to as Square, me).includes(p.sq)).slice(0, 1).forEach(without);
  }
  return out;
}

// ---------- what is true ----------

const top = async (look: Look, fen: string, nodes: number): Promise<EngineLine | undefined> => (await look(fen, { nodes, multipv: 1 }))[0];
/** Hundredths of a pawn for the side to move; a checkmate counts far more than any material. */
const score = (l: EngineLine): number => (l.mate !== undefined ? Math.sign(l.mate) * (10_000 - Math.abs(l.mate)) : l.cp ?? 0);

/** Does the move work in the changed position? Null when the answer is not clear. */
export async function judgeChange(m: LessonMoment, c: Change, look: Look, nodes = WHY_NODES): Promise<WhatIf | null> {
  const asked = askedOf(m);
  const then = asked && after(c.fen, asked.uci);
  if (!asked || !then) return null;
  const { ask, uci } = asked;
  const me = sideOf(c.fen), them = other(me);
  const answer = (yes: boolean, why: string | null | false, line: readonly string[]): WhatIf | null => (why ? { ...c, ask, uci, yes, why, line: [...line] } : null);
  const board = load(then)!;
  if (board.isCheckmate()) return ask === 'mates' ? answer(true, `${writeMove(c.fen, uci)} is checkmate.`, []) : null;
  if (!board.moves().length) return null;
  const r = await top(look, then, nodes);
  if (!r) return null;
  const reply = writeMove(then, r.uci);
  const mated = r.mate !== undefined && r.mate > 0;

  if (ask === 'mates') {
    if (r.mate !== undefined && r.mate < 0) return answer(true, `It's checkmate all the same. The best they have is ${reply}.`, r.pv);
    return -score(r) < NEARLY_MATE ? answer(false, `They answer ${reply}, and it's no checkmate.`, r.pv) : null;
  }

  const best = await top(look, c.fen, nodes);
  if (!best) return null;
  const cost = score(best) + score(r);
  /** What the pieces on the board are worth for him, before the move. */
  const standing = 100 * (me === 'w' ? 1 : -1) * balance(c.fen);
  const lost = mated ? null : wins(them, c.fen, [uci, ...r.pv], r, them);
  if (mated) {
    // lost whatever he plays: that says nothing about this move
    if (score(best) < -9_000) return null;
    return answer(false, r.mate === 1 ? `They play ${reply}, and that is checkmate.` : `They play ${reply}, and it ends in checkmate.`, r.pv);
  }
  if (lost && cost >= SOMETHING) return answer(false, clear(lost) && `They play ${reply} and win ${gainWords(lost)}.`, r.pv);
  if (ask === 'wins') {
    const won = r.mate === undefined ? wins(me, c.fen, [uci, ...r.pv], r, them) : null;
    if (won) return answer(true, clear(won) && `${writeMove(c.fen, uci)} still wins ${gainWords(won)}.`, r.pv);
    // he takes, they take back, and nobody is ahead
    const trade = r.uci.slice(2, 4) === uci.slice(2, 4) && !lost && -score(r) <= standing + UNDER;
    return trade ? answer(false, `They take back with ${reply}, and you have won nothing.`, r.pv) : null;
  }
  if (lost) return null;
  const sound = cost <= NOTHING || -score(r) >= standing - UNDER;
  if (!sound && cost > STILL_GOOD) return null;
  const held = await holds(m, then, r, look, nodes);
  return held && (sound || held.shown) ? answer(true, held.why, held.line) : null;
}

/** What is won can be named ("a knight for a pawn"): a tangle of takes that is only "material" teaches nothing here. */
const clear = (ev: Parameters<typeof gainWords>[0]): boolean => gainWords(ev) !== 'material';

interface Held {
  why: string;
  line: string[];
  /** The board shows it (the old reply loses something now): no need for the engine to call his move the best one too. */
  shown: boolean;
}

/** Why the move holds now: what became of the reply that punished it in the game. Null when the board does not show it. */
async function holds(m: LessonMoment, then: string, r: EngineLine, look: Look, nodes: number): Promise<Held | null> {
  const board = load(then)!;
  const me = other(sideOf(then));
  const was = m.refutation[0];
  const next = was && after(then, was);
  if (!next) {
    // that reply is gone: what they have left is harmless
    const [from, on] = [was?.slice(0, 2) as Square, was?.slice(2, 4) as Square];
    const taker = was && board.get(from), mine = was && board.get(on);
    const takes = board.get(r.uci.slice(2, 4) as Square);
    // "they take, and you lose nothing" would only be a riddle, unless he simply takes back
    const back = r.pv[1]?.slice(2, 4) === r.uci.slice(2, 4);
    const rest = takes && !back ? null : `The best they have is ${writeMove(then, r.uci)}, and you ${takes ? 'take back' : 'lose nothing'}.`;
    const why = !taker || taker.color === me ? rest
      : taker.type === 'k' && mine && mine.color === me && board.attackers(on, me).length ? `Their king can't take on ${on} any more, because your ${NAME[mine.type]} is protected now.`
        : rest && `${writeMove(m.fenAfter, was)} isn't possible any more. ${rest}`;
    return why ? { why, line: r.pv, shown: false } : null;
  }
  if (!load(next)!.moves().length) return null;
  // their old reply is their best one still: its line is known already
  const mine = r.uci === was && r.pv[1] ? { ...r, uci: r.pv[1], pv: r.pv.slice(1), ...(r.cp !== undefined ? { cp: -r.cp } : {}), ...(r.mate !== undefined ? { mate: -r.mate } : {}) } : null;
  const g = mine ?? await top(look, next, nodes);
  if (!g) return null;
  const it = writeMove(then, was), answer = writeMove(next, g.uci), line = [was, ...g.pv];
  if (g.mate !== undefined && g.mate > 0) return { why: `${it} doesn't work any more: you answer ${answer}, and it ends in checkmate.`, line, shown: true };
  if (m.why.kind === 'allows_mate') return { why: `${it} doesn't end the game any more: you answer ${answer}.`, line, shown: true };
  const won = wins(me, then, line, g, me);
  if (won) return clear(won) ? { why: `${it} doesn't work any more: you answer ${answer} and win ${gainWords(won)}.`, line, shown: true } : null;
  // an even trade: they take, he takes back
  return board.get(was.slice(2, 4) as Square) && g.uci.slice(2, 4) === was.slice(2, 4) ? { why: `After ${it} you take back with ${answer}, and nothing is lost.`, line, shown: false } : null;
}

/** The question about it, with the change in front. Never says "check" or "checkmate" about the move: that would tell. */
export function testWords(t: WhatIf): string {
  return `${t.say} ${testQuestion(t)}`;
}
/** The question alone. */
export function testQuestion(t: WhatIf): string {
  const it = bare(t.fen, t.uci);
  return t.ask === 'safe' ? `Is ${it} safe now?` : t.ask === 'wins' ? `Does ${it} still win something?` : `Does ${it} still lead to checkmate?`;
}
/** His two answers: yes and no. */
export const TEST_ANSWERS: Record<TestAsk, { yes: string; no: string }> = {
  safe: { yes: 'Yes, it\'s safe', no: 'No, it isn\'t' },
  wins: { yes: 'Yes, it does', no: 'No, not now' },
  mates: { yes: 'Yes, it does', no: 'No, not now' },
};

// ---------- which ones he gets ----------

/** The same order every time for one moment, another one for the next: nobody can guess "the first one is always yes". */
function shuffled<T>(xs: readonly T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const j = (h >>> 8) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every test is judged twice, the second time with a look this many times deeper. One they do not agree on is never asked. */
const SECOND_LOOK = 4;

/** Up to three tests about one moment, with a yes and a no among them whenever there are both. `alive`: he is still there. */
export async function testsFor(m: LessonMoment, look: Look, nodes = WHY_NODES, alive: () => boolean = () => true): Promise<WhatIf[]> {
  const yes: WhatIf[] = [], no: WhatIf[] = [];
  for (const c of changesFor(m)) {
    if (!alive()) return [];
    const first = await judgeChange(m, c, look, nodes);
    const t = first && await judgeChange(m, c, look, nodes * SECOND_LOOK);
    if (t && t.yes === first.yes) (t.yes ? yes : no).push(t);
    if (yes.length && no.length && yes.length + no.length >= MAX_TESTS) break;
  }
  // only yes or only no: one of them is enough, more would be answered without looking
  const few = !yes.length || !no.length;
  const picked = few ? [...yes, ...no].slice(0, 1) : [yes[0], no[0], ...[...yes.slice(1), ...no.slice(1)].slice(0, MAX_TESTS - 2)];
  return shuffled(picked, momentId(m));
}
