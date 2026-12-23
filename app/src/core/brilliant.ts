// The deep Brilliant check, run. The rule itself is in core/special.ts (BRILLIANT_CHECK,
// checkedVerdict): a move is only Brilliant when the Brilliant rule still holds at a search of 10 million nodes or more,
// on the engine the game was analysed with.
//  - Only the moves the rule picks on the analysis's own numbers (the candidates) are searched: both positions of the
//    move, with as many lines as the analysis's second look. Every other move is left alone.
//  - A game analysed at Maximum needs no search: its own second look (16 million nodes) is already that deep, so that
//    look is the check (saved as a check without lines).
//  - The result is saved on the move (MoveRecord.brilliantCheck), so a recount never needs the engine.
//  - New analyses get it inside core/analyse.ts. Saved games from before get it from the catch-up (withBrilliantCheck,
//    run in the background by store/brilliantCatchUp.ts): only their candidates that lack the check, never the whole
//    game again. BRILLIANT_STAMP on the analysis says that it is done.
import type { EngineLine, GameAnalysis, MoveRecord } from '../contracts/types';
import type { EngineKind } from '../engine/files';
import { budgetsFor, parseStamp } from '../engine/presets';
import { remark } from './opponent';
import { BRILLIANT_CHECK, SPECIAL_VERSION, brilliantCandidates, isCheckDeep } from './special';

/** Raise when the check itself changes: every saved game's candidates are then looked at again. */
export const BRILLIANT_VERSION = 1;

/**
 * Saved as GameAnalysis.brilliantStamp once every candidate of the game has its check. It names the Brilliant rules
 * (SPECIAL_VERSION) too: new rules can pick new candidates, and those need the check as well.
 */
export const BRILLIANT_STAMP = `b${BRILLIANT_VERSION}-s${SPECIAL_VERSION}`;

/** Every candidate of the game has had the check, with today's rules. */
export const brilliantChecked = (a: Pick<GameAnalysis, 'brilliantStamp'>): boolean => a.brilliantStamp === BRILLIANT_STAMP;

/** What a game's check runs on: the engine the game was analysed with, and the size and lines of its own second look. */
export interface CheckOwn { engine: EngineKind; nodes: number; lines: number }

/**
 * From an analysis's stamp ('sf19-lite-250k-1m-v2', or '...-l5-v2' for a game graded with 5 lines). A stamp that
 * cannot be read counts as Lite at Standard with 3 lines.
 */
export function checkOwnOf(stamp: string): CheckOwn {
  const s = parseStamp(stamp);
  const b = budgetsFor(s?.strength ?? 'standard', s?.lines);
  return { engine: s?.engine ?? 'lite', nodes: b.pass2Nodes, lines: b.pass2Lines };
}

/** The analysis's own second look is deep enough to be the check (a Maximum game): its catch-up needs no engine. */
export const checksWithoutEngine = (stamp: string): boolean => checkOwnOf(stamp).nodes >= BRILLIANT_CHECK.nodes;

/** Asks the engine for `lines` lines of a position at `nodes` nodes; [] for a position with no move. */
export type CheckLook = (fen: string, o: { nodes: number; lines: number }) => Promise<EngineLine[]>;

export interface Checked {
  /** The moves, the candidates now carrying their check. The marks are not worked out again here. */
  moves: MoveRecord[];
  /** Candidates that got a check. */
  added: number;
  /** Positions searched for it. */
  searches: number;
}

/**
 * The deep check for every Brilliant candidate of a game that lacks one. When the game's own second look is already
 * deep enough the check needs no engine. `look` null: the engine may not be used now, so a game that needs a search
 * gives null (it waits for later). `onPlanned` hears how many positions will be searched, before the first one.
 */
export async function checkBrilliants(
  moves: MoveRecord[],
  look: CheckLook | null,
  own: CheckOwn,
  onPlanned?: (searches: number) => void,
): Promise<Checked | null> {
  const todo = brilliantCandidates(moves).filter((i) => !isCheckDeep(moves[i].brilliantCheck));
  if (!todo.length) return { moves, added: 0, searches: 0 };
  const out = moves.slice();
  if (own.nodes >= BRILLIANT_CHECK.nodes) {
    // the analysis's own second look is the check
    for (const i of todo) out[i] = { ...moves[i], brilliantCheck: { nodes: own.nodes, engine: own.engine } };
    return { moves: out, added: todo.length, searches: 0 };
  }
  if (!look) return null;
  onPlanned?.(todo.length * 2);
  const o = { nodes: BRILLIANT_CHECK.nodes, lines: own.lines };
  await Promise.all(todo.map(async (i) => {
    const m = moves[i];
    const [before, after] = await Promise.all([look(m.fenBefore, o), look(m.fenAfter, o)]);
    out[i] = { ...m, brilliantCheck: { nodes: BRILLIANT_CHECK.nodes, engine: own.engine, before, after } };
  }));
  return { moves: out, added: todo.length, searches: todo.length * 2 };
}

/**
 * The catch-up for one saved analysis: the check for its candidates that lack it, then, when a check was added, the
 * marks of every move worked out again from the saved data with today's rules (core/opponent.ts remark, no engine), and
 * today's BRILLIANT_STAMP. Everything else is kept as it was, the date of the analysis too. The game is never analysed
 * again. Null when a search is needed but `look` is null.
 */
export async function withBrilliantCheck(a: GameAnalysis, look: CheckLook | null): Promise<(Checked & { analysis: GameAnalysis }) | null> {
  const r = await checkBrilliants(a.moves, look, checkOwnOf(a.budgetVersion));
  if (!r) return null;
  // without a new check, and with no saved Brilliant that lacks one, the marks already follow today's rules
  const unchecked = a.moves.some((m) => m.special === 'brilliant' && !isCheckDeep(m.brilliantCheck));
  const moves = r.added || unchecked ? remark(r.moves) : a.moves;
  return { ...r, analysis: { ...a, moves, brilliantStamp: BRILLIANT_STAMP } };
}
