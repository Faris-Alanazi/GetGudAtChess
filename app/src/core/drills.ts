import type { Drill, DrillCheck, EngineLine, GameAnalysis, LeakCause, SpotId } from '../contracts/types';
import { DRILL_ACCEPT_WITHIN, DRILL_CHECK, DRILL_MIN_COST, SRS_DAYS } from '../contracts/config';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BOX = SRS_DAYS.length - 1;

/** One drill per costly mistake that has a known best move. */
export function drillsFromAnalysis(a: GameAnalysis, now: number): Drill[] {
  const out: Drill[] = [];
  for (const e of a.ledger) {
    if (e.cost < DRILL_MIN_COST || !e.bestUci) continue;
    const move = a.moves.find((m) => m.ply === e.ply);
    const lines = move?.lines ?? [];
    const accepted = lines.length
      ? lines.filter((l) => l.win >= lines[0].win - DRILL_ACCEPT_WITHIN).map((l) => l.uci)
      : [];
    if (!accepted.includes(e.bestUci)) accepted.unshift(e.bestUci);
    out.push({
      id: e.id,
      kind: 'mistake',
      fen: e.fenBefore,
      sideToMove: e.fenBefore.split(' ')[1] === 'b' ? 'black' : 'white',
      acceptedUci: accepted,
      bestSan: e.bestSan ?? e.bestUci,
      playedSan: e.playedSan,
      cause: e.cause,
      ...(e.spot ? { spot: e.spot } : {}),
      tags: e.tags,
      gameId: e.gameId,
      ply: e.ply,
      createdAt: now,
      box: 0,
      dueAt: now,
      attempts: 0,
      correct: 0,
    });
  }
  return out;
}

/**
 * The engine's deeper verdict on one mistake position, from its top lines (best first, winning chances for the side
 * to move). Right: within DRILL_ACCEPT_WITHIN of the best. Good: within DRILL_CHECK.goodWithin. Clear when the
 * engine's lines reach a wrong move (or list every legal move), the move the player played is wrong, and the best move
 * found in the game's analysis is still right or good.
 */
export function drillVerdict(d: Drill, lines: EngineLine[], playedUci: string | null, now: number): DrillCheck {
  const base = { id: d.id, version: DRILL_CHECK.version, nodes: DRILL_CHECK.nodes, checkedAt: now, lines: lines.map((l) => ({ uci: l.uci, win: l.win })) };
  if (!lines.length) return { ...base, clear: false, accepted: [], good: [], why: 'no_moves' };
  const best = lines[0].win;
  const accepted = lines.filter((l) => l.win >= best - DRILL_ACCEPT_WITHIN).map((l) => l.uci);
  const good = lines.filter((l) => l.win < best - DRILL_ACCEPT_WITHIN && l.win >= best - DRILL_CHECK.goodWithin).map((l) => l.uci);
  const everyMoveListed = lines.length < DRILL_CHECK.lines;
  const reachesWrong = lines.some((l) => l.win < best - DRILL_CHECK.goodWithin);
  if (!reachesWrong && !everyMoveListed) return { ...base, clear: false, accepted, good, why: 'many_good_moves' };
  if (playedUci && (accepted.includes(playedUci) || good.includes(playedUci))) return { ...base, clear: false, accepted, good, why: 'played_move_is_fine' };
  if (d.acceptedUci[0] && !accepted.includes(d.acceptedUci[0]) && !good.includes(d.acceptedUci[0])) return { ...base, clear: false, accepted, good, why: 'best_move_changed' };
  return { ...base, clear: true, accepted, good };
}

/**
 * After a game's analysis is saved or counted again: its mistake positions follow the new list of costly moves
 * (the same test as drillsFromAnalysis). A position whose move is no longer on the list is retired, never deleted, and
 * keeps its practice history; one whose move is back is brought back; one whose best move changed gets the new answer,
 * as a new drill would, and is listed in `newAnswer` so its engine check is done again. The weak-spot label (`spot`)
 * always follows the new analysis. Positions the coach saved
 * (ids "coach:...") are not made from the list and are left alone. Only the drills that change are returned.
 */
export function reconcileDrills(a: GameAnalysis, drills: Drill[], now: number): { changed: Drill[]; retired: number; newAnswer: string[] } {
  const fresh = new Map(drillsFromAnalysis(a, now).map((d) => [d.id, d]));
  const changed: Drill[] = [];
  const newAnswer: string[] = [];
  let retired = 0;
  for (const d of drills) {
    if (d.gameId !== a.gameId || d.kind !== 'mistake' || d.id !== `${a.gameId}:${d.ply}`) continue;
    const f = fresh.get(d.id);
    if (!f) {
      if (!d.retired) { changed.push({ ...d, retired: true }); retired++; }
      continue;
    }
    const { retired: wasRetired, goodUci, spot: oldSpot, ...base } = d;
    // the weak-spot label always comes from the new analysis, also when the answer stays the same
    const rest = { ...base, ...(f.spot ? { spot: f.spot } : {}) };
    // only a different best move is a new answer: the moves accepted beside it come from the engine check (checkedDrills)
    const sameAnswer = d.bestSan === f.bestSan && d.acceptedUci[0] === f.acceptedUci[0];
    if (sameAnswer && !wasRetired && oldSpot === f.spot) continue;
    if (sameAnswer) { changed.push({ ...rest, ...(goodUci ? { goodUci } : {}) }); continue; }
    // the checked good moves belonged to the old answer: the new engine check gives them again
    changed.push({ ...rest, acceptedUci: f.acceptedUci, bestSan: f.bestSan });
    newAnswer.push(d.id);
  }
  return { changed, retired, newAnswer };
}

/** The mistake positions that can be practised: checked by the engine and clear, with the checked moves as the answer. */
export function checkedDrills(drills: Drill[], checks: Record<string, DrillCheck>): Drill[] {
  const out: Drill[] = [];
  for (const d of drills) {
    if (d.retired) continue;
    const c = checks[d.id];
    if (!c || c.version !== DRILL_CHECK.version || !c.clear) continue;
    out.push({ ...d, acceptedUci: c.accepted, goodUci: c.good });
  }
  return out;
}

/** How many mistake positions still wait for the deeper check: none yet, or one made with older rules or a smaller search. */
export function uncheckedDrills(drills: Drill[], checks: Record<string, DrillCheck>): number {
  return drills.filter((d) => needsCheck(d, checks[d.id])).length;
}

/** Whether a mistake position waits for the engine's deeper check: never for a retired one (no engine time spent on it). */
export function needsCheck(d: Drill, c: DrillCheck | undefined): boolean {
  if (d.retired) return false;
  return !c || c.version !== DRILL_CHECK.version || c.nodes !== DRILL_CHECK.nodes;
}

/** Spaced repetition: right moves the drill up one box, wrong sends it back to box 1. */
export function gradeDrill(d: Drill, correct: boolean, ms: number, now: number): Drill {
  const box = correct ? Math.min(MAX_BOX, d.box + 1) : 1;
  return {
    ...d,
    box,
    dueAt: now + SRS_DAYS[box] * DAY_MS,
    attempts: d.attempts + 1,
    correct: d.correct + (correct ? 1 : 0),
    lastMs: ms,
  };
}

/**
 * The order to serve due drills in when there are far too many: drills from the player's top problems
 * first, then the most costly mistakes, then the newest games.
 */
export function orderDueDrills(
  due: Drill[],
  info: { topCauses: LeakCause[]; topSpots?: SpotId[]; costOf: (d: Drill) => number; playedAt: (d: Drill) => number },
): Drill[] {
  const top = new Set(info.topCauses);
  // the precise weak spots decide when they are known; the broad causes are the fallback
  const spots = info.topSpots?.length ? new Set(info.topSpots) : null;
  const isTop = (d: Drill) => (spots ? !!d.spot && spots.has(d.spot) : top.has(d.cause));
  return due
    .map((d) => ({ d, top: isTop(d) ? 0 : 1, cost: info.costOf(d) || 0, at: info.playedAt(d) || 0 }))
    .sort((a, b) => a.top - b.top || b.cost - a.cost || b.at - a.at || a.d.id.localeCompare(b.d.id))
    .map((x) => x.d);
}
