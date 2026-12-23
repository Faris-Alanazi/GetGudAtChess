// The moments of a game the coach talks about: at most three, chosen by rules from the saved analysis (no AI). The move
// that decided the game comes first in line, then the costliest ones the board can explain. Two moments never come
// from the same slip (a knight left hanging for three moves is one lesson, not three).
import type { Square } from 'chess.js';
import type { Color, GameAnalysis, GameRecord, LedgerEvent, MoveRecord, SpotId } from '../../contracts/types';
import { BIG_MISTAKE_LOSS, DECIDED, MISTAKE_LOSS } from '../../contracts/config';
import type { MoveFacts } from '../protocol';
import { load, mateInOneMoves, nullMoveFen, uciToSan, winningCaptures } from '../../core/board';
import { lineLength, playLine, WINDOW, winOf } from '../../core/line';
import { phaseOf } from '../../core/phases';
import { isObvious, specialsOf } from '../../core/special';
import { spotOfMove } from '../../core/spots';
import { pliesToGain } from '../../core/tags';
import { explainMove, type MoveWhy } from '../../core/why';
import { slippedWin, whyLost } from '../../eval/losses';
import { isSpotId } from '../../eval/spots';
import type { GameStory } from './talk';

/** What went wrong: his move let them do something, their threat stood there already, he missed his own chance, or a weaker move. */
export type MomentKind = 'unsafe' | 'threat' | 'chance' | 'better';
/** What he looks for on the board before the coach explains: their reply, their threat, or his own better move. Null: too deep to ask. */
export type Ask = 'reply' | 'threat' | 'move';

export interface LessonMoment {
  gameId: string;
  /** The game's own ply of his move. */
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Their move just before his. */
  prev?: { fen: string; uci: string; san: string };
  kind: MomentKind;
  ask: Ask | null;
  spot?: SpotId;
  why: MoveWhy;
  /** Winning chance points the move cost, and his chance before and after it (with best play). */
  cost: number;
  winBefore: number;
  winAfter: number;
  best: { uci: string; san: string; line: string[] };
  /** Their best answer to his move and what follows (uci); empty when the analysis has none. */
  refutation: string[];
  /** Seconds he used, and what his clock showed after the move. */
  spent?: number;
  clock?: number;
  /** This move decided the game. */
  decided: boolean;
  /** The saved engine lines of the position before his move. */
  lines: { uci: string; win: number }[];
}

export const MAX_MOMENTS = 3;
/** Below this many seconds left nobody thinks: such a moment is a clock problem first. */
const SCRAMBLE = 10;

const kindOf = (why: MoveWhy): MomentKind => (why.kind === 'loses_material' ? (why.mechanism === 'ignored_threat' ? 'threat' : 'unsafe')
  : why.kind === 'allows_mate' ? 'unsafe' : why.kind === 'quiet' ? 'better' : 'chance');

/** What can fairly be asked: never something only the engine sees many moves deep. */
function askOf(kind: MomentKind, why: MoveWhy, deep: number, fenBefore: string, refutation: string[]): Ask | null {
  if (kind === 'chance' || kind === 'better') return 'move';
  if (!refutation.length) return null;
  if (kind === 'threat') return nullMoveFen(fenBefore) ? 'threat' : 'reply';
  if (why.kind === 'allows_mate') return deep <= 5 ? 'reply' : null;
  return why.mechanism !== 'other' || deep <= 3 ? 'reply' : null;
}

/** One costly move, before its reason is worked out. */
interface Costly extends Omit<LessonMoment, 'kind' | 'ask' | 'why' | 'best' | 'decided'> {
  /** The engine's best line before the move. */
  line: string[];
  /** How many half-moves until the point shows (their answer is 1). */
  deep: number;
}

function toMoment({ line, deep, ...x }: Costly): LessonMoment | null {
  const why = explainMove({ fenBefore: x.fenBefore, uci: x.uci, refutation: x.refutation, bestLine: line, mine: true });
  if (!why || !line.length || line[0] === x.uci) return null;
  const san = uciToSan(x.fenBefore, line[0]);
  if (!san) return null;
  const kind = kindOf(why);
  return { ...x, kind, ask: askOf(kind, why, deep, x.fenBefore, x.refutation), why, best: { uci: line[0], san, line }, decided: false };
}

/** What he had instead was there to be seen: something that could just be taken, or a line that wins within two of his moves. And nothing else comes near it. */
function inSight({ fenBefore, color, best, lines }: LessonMoment): boolean {
  if (lines[1] && lines[0].win - lines[1].win < CLEARLY) return false;
  const win = winOf(playLine(fenBefore, best.line, lineLength(WINDOW)), color === 'white' ? 'w' : 'b');
  return (!!win && win.at <= 3) || winningCaptures(fenBefore).some((x) => x.uci === best.uci);
}
const CLEARLY = 8;

/** He is asked for the better move and has just found it: "this move" would be that one. So the one he played gets its name. */
function byName(why: MoveWhy, it: string): MoveWhy {
  const named = (t: string) => t.replace(/^After this move\b/, `After ${it}`).replace(/^This lets (them|their \w+)\b/, (_, who: string) => `After ${it} ${who === 'them' ? 'they' : who} can`);
  return { ...why, summary: named(why.summary), steps: why.steps.map((s) => ({ ...s, text: named(s.text) })) };
}

/** One costly move as a moment, or null when its saved analysis cannot explain it. */
export function momentOf(gameId: string, m: MoveRecord, e: LedgerEvent, prev: MoveRecord | undefined): LessonMoment | null {
  const x = toMoment({
    gameId, ply: m.ply, moveNumber: m.moveNumber, color: m.color, san: m.san, uci: m.uci, fenBefore: m.fenBefore, fenAfter: m.fenAfter,
    ...(prev ? { prev: { fen: prev.fenBefore, uci: prev.uci, san: prev.san } } : {}),
    ...(e.spot && isSpotId(e.spot) ? { spot: e.spot } : {}),
    cost: e.cost, winBefore: m.winBefore, winAfter: m.winAfter,
    refutation: e.refutation?.length ? e.refutation : m.refutation ?? [],
    ...(m.timeSpent !== undefined ? { spent: m.timeSpent } : {}), ...(m.clockAfter !== undefined ? { clock: m.clockAfter } : {}),
    lines: (m.lines ?? []).map((l) => ({ uci: l.uci, win: l.win })),
    line: m.lines?.[0]?.pv?.length ? m.lines[0].pv : m.bestUci ? [m.bestUci] : [],
    deep: e.depthPlies ?? 1,
  });
  // nobody sees that far what they do to him; but the better move can still be asked for
  return x && !x.ask && inSight(x) ? { ...x, ask: 'move', why: byName(x.why, x.color === 'black' ? `...${x.san}` : x.san) } : x;
}

/** The same for a move he has just played on the Play page, from the engine's look at it. `prev`: their move just before. */
export function momentInPlay(f: MoveFacts, gameId: string, prev?: LessonMoment['prev']): LessonMoment | null {
  const refutation = f.reply?.length ? f.reply : f.punishUci ? [f.punishUci] : [];
  const line = f.lines?.[0]?.pv.length ? f.lines[0].pv : f.bestUci ? [f.bestUci] : [];
  if (!line.length) return null;
  const moveNumber = Number(f.fenBefore.split(' ')[5]) || 1;
  return toMoment({
    gameId, ply: f.ply, moveNumber, color: f.fenBefore.split(' ')[1] === 'b' ? 'black' : 'white', san: f.san, uci: f.uci, fenBefore: f.fenBefore, fenAfter: f.fenAfter,
    ...(prev ? { prev } : {}),
    spot: spotOfMove({ fenBefore: f.fenBefore, uci: f.uci, refutation, bestUci: line[0], lines: [{ uci: line[0], san: '', win: f.winBefore, pv: line, depth: 0 }], phase: phaseOf(f.fenBefore), winBefore: f.winBefore }),
    cost: f.loss, winBefore: f.winBefore, winAfter: f.winAfter, refutation, line,
    lines: (f.lines ?? []).map((l) => ({ uci: l.uci, win: l.win })),
    deep: pliesToGain(f.fenAfter, refutation) ?? 1,
  });
}

/** The square of the piece that is lost, or that could have been won: the same one twice in a row is one slip. */
const point = (x: LessonMoment): string => {
  const marks = x.why.steps.flatMap((s) => s.squares.filter((q) => q.color === (x.kind === 'chance' ? 'yellow' : 'red')).map((q) => q.square));
  return marks[0] ?? '';
};
/** Two costly moves of his, at most two of his turns apart, about the same thing. */
function sameSlip(a: LessonMoment, b: LessonMoment): boolean {
  if (Math.abs(a.ply - b.ply) > 4) return false;
  if (a.best.uci === b.best.uci) return true;
  if (a.refutation[0] && a.refutation[0] === b.refutation[0]) return true;
  return point(a) !== '' && point(a) === point(b);
}

/**
 * How much a moment teaches: its cost, more when it decided the game and the board can say why, less when all was lost already,
 * and least when there is only the engine's word for it.
 */
export function weight(x: LessonMoment, focus: readonly SpotId[] = []): number {
  const said = x.why.kind !== 'quiet' && x.why.mechanism !== 'other' && x.why.how !== 'later';
  let w = x.cost;
  if (x.decided) w *= 2;
  if (!said) w *= 0.55;
  if (x.why.bare) w *= 0.6;
  if (!x.ask) w *= 0.6;
  if (x.winBefore < 20) w *= 0.35;
  else if (x.winBefore < 35) w *= 0.7;
  if (x.clock !== undefined && x.clock + (x.spent ?? 0) < SCRAMBLE) w *= 0.5;
  if (x.spot && focus.includes(x.spot)) w *= 1.25;
  return w;
}

/** His costly moves of one game as moments, in the order of the game. */
export function allMoments(game: Pick<GameRecord, 'id' | 'result' | 'termination'>, a: GameAnalysis): LessonMoment[] {
  const by = new Map(a.moves.map((m) => [m.ply, m]));
  const loss = whyLost(game, a);
  const slip = loss ? null : slippedWin(game, a);
  const deciders = new Set([loss?.decider?.ply, slip?.ply].filter((p) => p !== undefined));
  const out: LessonMoment[] = [];
  for (const e of [...a.ledger].sort((x, y) => x.ply - y.ply)) {
    const m = by.get(e.ply);
    if (!m?.isPlayer || e.cost < MISTAKE_LOSS || m.winBefore < DECIDED.low) continue;
    // a won game that stays won teaches little; one that falls apart in a move teaches the most
    if (m.winBefore > DECIDED.high && e.cost < BIG_MISTAKE_LOSS) continue;
    const x = momentOf(game.id, m, e, by.get(e.ply - 1));
    if (x) out.push({ ...x, decided: deciders.has(e.ply) });
  }
  return out;
}

/** The moments of the lesson: at most three, in the order of the game. `focus`: the weak spots he works on now. */
export function lessonMoments(game: Pick<GameRecord, 'id' | 'result' | 'termination'>, a: GameAnalysis | undefined, focus: readonly SpotId[] = []): LessonMoment[] {
  if (!a) return [];
  const all = allMoments(game, a).map((x) => ({ x, w: weight(x, focus) })).sort((p, q) => q.w - p.w || p.x.ply - q.x.ply);
  const out: LessonMoment[] = [];
  for (const { x } of all) {
    if (out.length === MAX_MOMENTS) break;
    if (!out.some((o) => sameSlip(o, x))) out.push(x);
  }
  return out.sort((p, q) => p.ply - q.ply);
}

/** How the game went, for the coach's first sentence. */
export function storyOf(game: Pick<GameRecord, 'result' | 'termination'>, a: GameAnalysis): GameStory {
  if (game.result === 'win') return 'win';
  if (game.result === 'draw') return slippedWin(game, a) ? 'draw_slip' : 'draw';
  return whyLost(game, a)?.how ?? 'slide';
}

/** One moment by its game and its move. */
export const momentId = (m: Pick<LessonMoment, 'gameId' | 'ply'>): string => `${m.gameId}:${m.ply}`;

/**
 * Something he did well in the game: a Brilliant or Great move, a win he found, a threat he stopped, or a long stretch
 * without a mistake. A coach says that first. Praise for the obvious move is worth nothing: taking back, taking what simply
 * stands there, or an answer in the opening that everyone plays.
 */
export interface GoodMoment {
  ply: number;
  moveNumber: number;
  /** As it is said: "Nf3", or "...Nf6" for Black. */
  san: string;
  what: 'brilliant' | 'great' | 'mate' | 'found' | 'stopped' | 'steady';
  /** stopped: what they threatened, "your knight on c6" or "checkmate". */
  about?: string;
  /** steady: so many moves in a row, `ply` is the last of them. */
  n?: number;
}

/** Up to here the answers are known opening moves. */
const OPENING_MOVES = 8;
/** A threat worth a word: a piece, or a rook for a knight. */
const BIG_THREAT = 2;
/** So many moves in a row without a mistake are worth a word. */
const STEADY = 10;
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;

/** What they were about to win when his move put an end to it, and how much that was. */
function stopped(m: MoveRecord, prev: MoveRecord | undefined): { about: string; worth: number } | null {
  const free = nullMoveFen(m.fenBefore);
  if (!free || m.moveNumber <= OPENING_MOVES || m.loss >= 3 || isObvious(m.fenBefore, m.uci, prev)) return null;
  if (mateInOneMoves(free).length) return mateInOneMoves(m.fenAfter).length ? null : { about: 'checkmate', worth: 100 };
  const was = new Set(prev ? winningCaptures(prev.fenBefore).map((c) => c.uci) : []);
  const top = winningCaptures(free).filter((c) => !was.has(c.uci)).sort((x, y) => y.gain - x.gain)[0];
  if (!top || top.gain < BIG_THREAT || winningCaptures(m.fenAfter).some((c) => c.gain >= BIG_THREAT)) return null;
  const on = top.uci.slice(2, 4) as Square;
  const piece = load(free)?.get(on);
  return piece ? { about: `your ${NAME[piece.type]} on ${on}`, worth: top.gain } : null;
}

/** His longest stretch of moves without a mistake while the game was open. */
function steady(moves: readonly MoveRecord[]): { last: MoveRecord; n: number } | null {
  let n = 0;
  let best: { last: MoveRecord; n: number } | null = null;
  for (const m of moves) {
    if (!m.isPlayer) continue;
    n = m.loss < MISTAKE_LOSS && m.winBefore > DECIDED.low && m.winBefore < DECIDED.high ? n + 1 : 0;
    if (n >= STEADY && n > (best?.n ?? 0)) best = { last: m, n };
  }
  return best;
}

export function goodMoment(a: GameAnalysis | undefined): GoodMoment | null {
  if (!a) return null;
  const by = new Map(a.moves.map((m) => [m.ply, m]));
  const at = (ply: number, what: GoodMoment['what']): GoodMoment | null => {
    const m = by.get(ply);
    return m?.isPlayer ? { ply, moveNumber: m.moveNumber, san: m.color === 'black' ? `...${m.san}` : m.san, what } : null;
  };
  const specials = [...specialsOf(a)];
  const special = specials.find(([, s]) => s === 'brilliant') ?? specials.at(-1);
  if (special) { const g = at(special[0], special[1]); if (g) return g; }
  const last = a.moves.at(-1);
  if (last?.isPlayer && last.san.endsWith('#')) return at(last.ply, 'mate');
  const found = a.chances.find((c) => {
    const m = c.found && c.kind === 'winning_shot' ? by.get(c.ply) : undefined;
    return m && !isObvious(m.fenBefore, m.uci, by.get(c.ply - 1));
  });
  if (found) return at(found.ply, 'found');
  const threats = a.threats.flatMap((t) => {
    const m = by.get(t.ply);
    const x = t.handled && m ? stopped(m, by.get(t.ply - 1)) : null;
    return x ? [{ ply: t.ply, ...x }] : [];
  }).sort((x, y) => y.worth - x.worth);
  const save = threats[0] && at(threats[0].ply, 'stopped');
  if (save) return { ...save, about: threats[0].about };
  const run = steady(a.moves);
  const end = run && at(run.last.ply, 'steady');
  return end ? { ...end, n: run!.n } : null;
}
