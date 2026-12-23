import type { Budgets } from '../engine/presets';
import type { EngineLine, GameAnalysis, GameRecord, MoveRecord, ParsedMove } from '../contracts/types';
import { DECIDED, ENGINE, LEDGER_MIN_LOSS, SHOT } from '../contracts/config';
import { isCheckOrCapture, load } from './board';
import { clockFacts } from './clock';
import type { EnginePool } from './engine/pool';
import { EVENTS_VERSION, buildEvents, summarise } from './events';
import { opponentSide } from './opponent';
import { parseGame } from './pgn';
import { phasesForGame } from './phases';
import { replyTakesPiece, withMarks } from './marks';
import { SPECIAL, SPECIAL_VERSION, looksSpecial, specialInput, type SpecialInput } from './special';
import { labelFor, moveAccuracy } from './win';
import { drawByRule, withDrawnEnd } from './drawn';
import { BRILLIANT_STAMP, checkBrilliants, checkOwnOf, type CheckLook } from './brilliant';

function abortError(): Error {
  const e = new Error('Analysis was stopped.');
  e.name = 'AbortError';
  return e;
}

/**
 * The forced mates around one move, from the MOVER's view: after the move played (`mateIn`) and after the engine's
 * best move instead (`bestMateIn`). The engine reports a mate from the side-to-move's view, so the value at the
 * position after the move belongs to the opponent and its sign is turned around.
 */
function mateFields(P: EngineLine[], Q: EngineLine[], fenAfter: string): Pick<MoveRecord, 'mateIn' | 'bestMateIn'> {
  const out: Pick<MoveRecord, 'mateIn' | 'bestMateIn'> = {};
  if (Q.length === 0) {
    if (load(fenAfter)?.isCheckmate()) out.mateIn = 0;   // the mover has just mated
  } else if (Q[0].mate !== undefined) {
    const v = -Q[0].mate;
    out.mateIn = v === 0 ? 0 : v;                        // keep a plain 0, never -0
  }
  if (P[0]?.mate !== undefined) out.bestMateIn = P[0].mate;
  return out;
}

/** What the engine's second-best move was worth, from the mover's view. Absent when there was only one line. */
function secondBestOf(P: EngineLine[]): MoveRecord['secondBest'] {
  const s = P[1];
  if (!s) return undefined;
  if (s.mate !== undefined) return { mateIn: s.mate };
  if (s.cp !== undefined) return { cp: s.cp };
  return undefined;
}

/** The mover's numbers for one move from the lines at P (before) and Q (after). */
function moveNumbers(P: EngineLine[], Q: EngineLine[], fenAfter: string) {
  const winBefore = P[0]?.win ?? 50;
  let winAfter: number;
  if (Q.length === 0) winAfter = load(fenAfter)?.isCheckmate() ? 100 : 50;
  else winAfter = 100 - Q[0].win;
  return { winBefore, winAfter, loss: Math.max(0, winBefore - winAfter), secondWin: P[1]?.win };
}

/** The numbers the Brilliant and Great rules need for move `i`, from the lines there are now. */
function specialNumbers(parsed: ParsedMove[], lines: EngineLine[][], i: number): SpecialInput {
  const m = parsed[i];
  const P = lines[i];
  const Q = lines[i + 1];
  return specialInput(m, moveNumbers(P, Q, m.fenAfter), P, Q, parsed[i - 1]);
}

/** The moves (indices) that look Brilliant or Great on the lines there are now: they are worth the long look. */
export function specialCandidates(parsed: ParsedMove[], lines: EngineLine[][]): number[] {
  return parsed.map((_, i) => i).filter((i) => {
    try {
      return looksSpecial(specialNumbers(parsed, lines, i));
    } catch {
      return false; // a position the rules cannot read: no mark
    }
  });
}

/**
 * Positions that get the deeper second pass (indices into the position list), in two groups:
 *  - `plain`: as before the grading study - a move that loses 5 or more, a missed shot, a short mate to find.
 *    There the deep numbers ARE the plain numbers (they were already, so saved games keep their marks).
 *  - `facts`: the moves that could be Brilliant or Great; every position where the side to
 *    move sits on the +-10 pawn cap (97.4 or more, 2.6 or less), where a forced mate can hide; and the sacrifice
 *    sniff, a move whose best reply takes a piece of the mover's that is not a pawn. There the deep look only decides
 *    Brilliant, Great and Miss: it never re-decides a plain mark, or the Best count would drift with search depth.
 */
export function deepPlan(
  parsed: ParsedMove[],
  lines: EngineLine[][],
  playerColor: GameRecord['playerColor'],
): { plain: number[]; facts: number[] } {
  const plain = new Set<number>();
  const facts = new Set<number>();
  // a move that looks Brilliant or Great: the long look at both of its positions decides
  for (const i of specialCandidates(parsed, lines)) {
    facts.add(i);
    facts.add(i + 1);
  }
  // a forced mate can hide behind the cap: the deep look finds out
  lines.forEach((l, i) => {
    const w = l[0]?.win;
    if (w !== undefined && (w >= SPECIAL.wonCapped || w <= 100 - SPECIAL.wonCapped)) facts.add(i);
  });
  parsed.forEach((m, i) => {
    const P = lines[i];
    const Q = lines[i + 1];
    const { winBefore, loss, secondWin } = moveNumbers(P, Q, m.fenAfter);
    if (loss >= LEDGER_MIN_LOSS) {
      plain.add(i);
      if (Q.length) plain.add(i + 1);
    }
    // the sacrifice sniff
    const reply = Q[0]?.uci;
    if (reply && replyTakesPiece(m.fenAfter, reply)) {
      facts.add(i);
      facts.add(i + 1);
    }
    if (m.color === playerColor) {
      if (secondWin !== undefined && winBefore - secondWin >= SHOT.gap && winBefore >= SHOT.minWin) plain.add(i);
      // mate-in-1..3 chances need the deep lines too, so the summary can count them
      const mate = P[0]?.mate;
      if (mate !== undefined && mate >= 1 && mate <= 3) plain.add(i);
    }
  });
  const keep = (set: Set<number>) => [...set].filter((i) => lines[i]?.length > 0).sort((a, b) => a - b);
  return { plain: keep(plain), facts: keep(facts).filter((i) => !plain.has(i)) };
}

/** Every position that gets the deeper second pass (indices into the position list). */
export function pass2Positions(
  parsed: ParsedMove[],
  lines: EngineLine[][],
  playerColor: GameRecord['playerColor'],
): number[] {
  const { plain, facts } = deepPlan(parsed, lines, playerColor);
  return [...plain, ...facts].sort((a, b) => a - b);
}

export async function analyseGame(
  game: GameRecord,
  pool: Pick<EnginePool, 'analyse'>,
  opts: {
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
    /** The node budgets of the chosen strength (src/engine/presets.ts); today's Standard when left out. */
    budgets?: Budgets;
    /** Saved as budgetVersion; ENGINE.budgetVersion (Lite, Standard) when left out. */
    stamp?: string;
    /** The deep Brilliant check (core/brilliant.ts), on unless false. Without it no move is marked Brilliant. */
    brilliantCheck?: boolean;
  } = {},
): Promise<GameAnalysis> {
  const B: Budgets = opts.budgets ?? { pass1Nodes: ENGINE.pass1Nodes, pass1Lines: ENGINE.pass1Lines, pass2Nodes: ENGINE.pass2Nodes, pass2Lines: ENGINE.pass2Lines };
  const { signal, onProgress } = opts;
  const check = () => { if (signal?.aborted) throw abortError(); };
  check();
  const pg = parseGame(game.pgn);
  const parsed = pg.moves;
  const fens = [parsed.length ? parsed[0].fenBefore : pg.startFen, ...parsed.map((m) => m.fenAfter)];

  let done = 0;
  let total = fens.length;
  const tick = () => { done++; onProgress?.(done, total); };
  onProgress?.(0, total);

  // Pass 1: every position
  const lines: EngineLine[][] = await Promise.all(
    fens.map(async (fen) => {
      check();
      const l = await pool.analyse(fen, { nodes: B.pass1Nodes, multipv: B.pass1Lines });
      check();
      tick();
      return l;
    }),
  );

  // Pass 2: the positions that matter
  const plan = deepPlan(parsed, lines, game.playerColor);
  const deepIdx = [...plan.plain, ...plan.facts];
  total += deepIdx.length;
  onProgress?.(done, total);
  const deep = new Map<number, EngineLine[]>();
  await Promise.all(
    deepIdx.map(async (i) => {
      check();
      const l = await pool.analyse(fens[i], { nodes: B.pass2Nodes, multipv: B.pass2Lines });
      check();
      deep.set(i, l);
      tick();
    }),
  );
  // the last move of a game: Brilliant and Great compare two numbers of the same depth. When the deep lines before
  // it do not include the move played, the final position gets its own deep look (not needed when the game ended
  // in mate, stalemate or a draw by rule: the value after the move is then known exactly)
  const L = parsed.length - 1;
  const lastDeep = L >= 0 ? deep.get(L) : undefined;
  if (lastDeep?.length && !deep.has(L + 1) && lines[L + 1]?.length && !drawByRule(parsed)
      && !lastDeep.some((l) => l.uci === parsed[L].uci)) {
    total += 1;
    onProgress?.(done, total);
    check();
    const l = await pool.analyse(fens[L + 1], { nodes: B.pass2Nodes, multipv: B.pass2Lines });
    check();
    deep.set(L + 1, l);
    tick();
  }
  // the deep look: its numbers become the plain numbers only where they did before the grading study (`plan.plain`);
  // everywhere it was taken, its lines are what Brilliant, Great and Miss are decided on (`facts`)
  const plainDeep = new Set(plan.plain);
  const facts: EngineLine[][] = lines.slice();
  for (const [i, l] of deep) {
    if (!l.length) continue;
    facts[i] = l;
    if (plainDeep.has(i)) lines[i] = l;
  }

  const phases = phasesForGame(parsed);
  const clocks = clockFacts(parsed, game.baseSeconds, game.incrementSeconds);
  const moves: MoveRecord[] = [];
  parsed.forEach((m, i) => {
    const P = lines[i];
    const Q = lines[i + 1];
    const { winBefore, winAfter, loss, secondWin } = moveNumbers(P, Q, m.fenAfter);
    const best = P[0];
    const isBest = best ? best.uci === m.uci : undefined;
    // the deepest lines there are, for the mate facts and the second choice
    const FP = facts[i];
    const FQ = facts[i + 1] ?? [];
    const rec: MoveRecord = {
      ply: m.ply,
      moveNumber: m.moveNumber,
      color: m.color,
      isPlayer: m.color === game.playerColor,
      san: m.san,
      uci: m.uci,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      winBefore,
      winAfter,
      loss,
      accuracy: moveAccuracy(loss),
      // the plain mark; Miss, Brilliant and Great are added below from every move's facts (core/marks.ts)
      label: labelFor(loss, isBest, false),
      bestUci: best?.uci,
      bestSan: best?.san,
      secondWin,
      whiteWinAfter: m.color === 'white' ? winAfter : 100 - winAfter,
      phase: phases[i],
      clockAfter: m.clock,
      timeSpent: clocks[i].timeSpent,
      clockState: clocks[i].clockState,
      decided: winBefore >= DECIDED.high || winBefore <= DECIDED.low,
      bestIsForcing: best ? isCheckOrCapture(m.fenBefore, best.uci) : undefined,
      // a forced mate, and the engine's second choice: the second line comes free with the pass the app already runs
      ...mateFields(FP, FQ, m.fenAfter),
      ...(secondBestOf(FP) ? { secondBest: secondBestOf(FP) } : {}),
    };
    if (deep.has(i) && FP.length) {
      rec.deep = true;
      rec.lines = FP;
    }
    if (deep.has(i + 1) && FQ.length) {
      rec.refutation = FQ[0].pv;
      // no next move saves the deep lines of the final position: their value is kept on the last move
      if (i === L && deep.has(i)) rec.deepWinAfter = 100 - FQ[0].win;
    }
    moves.push(rec);
  });
  // Miss, Brilliant and Great, from the saved facts of every move: the same rules as the recount of saved games.
  // Brilliant and Great only where both positions had the deep look. A draw by rule at the end is worth 50 (decisions §8).
  let marked = withMarks(withDrawnEnd(moves));
  // The deep Brilliant check (core/brilliant.ts): the moves the Brilliant rule picks are searched again at 10 million
  // nodes or more (no search at Maximum: its second look is already that deep). A Brilliant stands only when it holds.
  let brilliantStamp: string | undefined;
  if (opts.brilliantCheck !== false) {
    const own = { ...checkOwnOf(opts.stamp ?? ENGINE.budgetVersion), nodes: B.pass2Nodes, lines: B.pass2Lines };
    const look: CheckLook = async (fen, o) => {
      check();
      const l = await pool.analyse(fen, { nodes: o.nodes, multipv: o.lines });
      check();
      tick();
      return l;
    };
    try {
      const r = await checkBrilliants(marked, look, own, (n) => {
        total += n;
        onProgress?.(done, total);
      });
      if (r?.added) marked = withMarks(r.moves);
      brilliantStamp = BRILLIANT_STAMP;
    } catch (e) {
      if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
      // the engine failed on the check: those moves stay unconfirmed (no Brilliant), and the catch-up tries again later
    }
  }

  const { ledger, chances, threats } = buildEvents(game, marked);
  const summary = summarise(game, marked, ledger);
  return {
    id: game.id,
    gameId: game.id,
    budgetVersion: opts.stamp ?? ENGINE.budgetVersion,
    analysedAt: Date.now(),
    status: 'complete',
    specialVersion: SPECIAL_VERSION,
    eventsVersion: EVENTS_VERSION,
    ...(brilliantStamp ? { brilliantStamp } : {}),
    moves: marked,
    ledger,
    chances,
    threats,
    summary,
    // the same events from the opponent's side: the yardstick on the Progress page
    opponent: opponentSide(game, marked),
  };
}
