// The background job that checks practice a second time with the engine. It runs in the dev server with a few
// engines side by side:
//   1. every won position that got away (the page "Win it", server/vision/winJob.ts): one small file per game in
//      local-data/win_checks/. They are few and quick, so a new player's day has its game to win within a minute.
//   2. every mistake position (Train, My mistakes): a deeper look at its best moves (core/drills.ts drillVerdict);
//      one small file per position in local-data/drill_checks/. Only clear positions are practised.
//   3. "Safe or not?" rounds from his games, until enough of them wait to be asked (server/vision/safeJob.ts); one small
//      file per position in local-data/safe_rounds/.
//   4. every move of every analysed game, newest games first: the engine's second opinion on look 2 of board
//      vision (server/vision/verify.ts); one small file per game in local-data/vision_checks/. Practice asks look 2
//      only on moves where the rule and the engine agree.
// Anything is checked again when its rules or search size change.
import { Chess } from 'chess.js';
import type { Drill, DrillCheck, VisionCheckFile } from '../../src/contracts/types';
import { DRILL_CHECK } from '../../src/contracts/config';
import { drillVerdict, needsCheck } from '../../src/core/drills';
import { VISION_VERSION, pictureOf } from '../../src/core/vision';
import { exists, gamesAndAnalyses, readAll, save } from '../coach/data';
import { newEngine, type CoachEngine } from '../coach/nodeEngine';
import { fillSafeRounds } from './safeJob';
import { CHECK_NODES, checkDanger } from './verify';
import { checkWins } from './winJob';

export const CHECKS = 'vision_checks';
export const DRILL_CHECKS = 'drill_checks';
/** Engines side by side (the computer stays usable: each takes one thread). */
const ENGINES = Math.max(1, Number(process.env.CHESS_VISION_ENGINES) || 6);
const FIRST_SCAN_MS = 20_000;
const SCAN_EVERY_MS = 3 * 60_000;

export interface JobStatus {
  running: boolean;
  /** Games analysed, and games whose moves are checked. */
  total: number;
  done: number;
  /** Mistake positions, and positions checked. */
  drillsTotal: number;
  drillsDone: number;
  /** "Safe or not?" rounds that wait to be asked, and positions still to be looked at for them. */
  safeReady: number;
  safeWaiting: number;
  /** Won games that got away and still wait for their second look. */
  winsWaiting: number;
  version: number;
  error?: string;
}
const NOTHING: Omit<JobStatus, 'version'> = { running: false, total: 0, done: 0, drillsTotal: 0, drillsDone: 0, safeReady: 0, safeWaiting: 0, winsWaiting: 0 };

const KEY = Symbol.for('chess-coach.vision-job');
type State = { status: JobStatus; timer: ReturnType<typeof setInterval> | null; appRoot: string };
type G = typeof globalThis & { [KEY]?: State };

function state(): State | undefined {
  return (globalThis as G)[KEY];
}

/** Starts the job once per dev server (it survives reloads of this module). */
export function startVisionJob(appRoot: string): void {
  const g = globalThis as G;
  if (g[KEY]) return;
  g[KEY] = { status: { ...NOTHING, version: VISION_VERSION }, timer: null, appRoot };
  setTimeout(() => void scan(), FIRST_SCAN_MS);
  g[KEY]!.timer = setInterval(() => void scan(), SCAN_EVERY_MS);
}

export function jobStatus(): JobStatus {
  return state()?.status ?? { ...NOTHING, version: VISION_VERSION };
}

/** Looks for games without an up-to-date check, and checks them. One scan at a time. */
export async function scan(): Promise<void> {
  const s = state();
  if (!s || s.status.running) return;
  s.status.running = true;
  s.status.error = undefined;
  let engines: CoachEngine[] = [];
  try {
    engines = Array.from({ length: ENGINES }, () => newEngine(s.appRoot));
    await checkWins(s.status, engines);
    await checkDrills(s.status, engines);
    await fillSafeRounds(s.status, engines);
    const { games, analyses } = await gamesAndAnalyses();
    const have = new Map((await readAll<VisionCheckFile>(CHECKS)).map((c) => [c.id, c]));
    const ready = games.filter((g) => analyses[g.id]?.moves?.length);
    const fresh = (id: string) => {
      const c = have.get(id);
      return !!c && c.version === VISION_VERSION && c.nodes === CHECK_NODES;
    };
    const todo = ready.filter((g) => !fresh(g.id)).sort((a, b) => b.playedAt - a.playedAt);
    s.status.total = ready.length;
    s.status.done = ready.length - todo.length;
    if (!todo.length) return;
    for (const g of todo) {
      // the player may have deleted this game (or everything) since the scan began: nothing is checked or saved for it
      if (!(await exists('games', g.id))) continue;
      const moves = analyses[g.id].moves;
      const file: VisionCheckFile = { id: g.id, version: VISION_VERSION, nodes: CHECK_NODES, checkedAt: Date.now(), ok: [], checks: [], differs: [] };
      let next = 0;
      await Promise.all(engines.map(async (engine) => {
        while (next < moves.length) {
          const m = moves[next++];
          const p = pictureOf(m.fenBefore, m.uci);
          if (!p) {
            file.differs.push(m.ply);
            continue;
          }
          const check = await checkDanger(engine, p, CHECK_NODES);
          (check.status === 'ok' ? file.ok : check.status === 'check' ? file.checks : file.differs).push(m.ply);
        }
      }));
      for (const list of [file.ok, file.checks, file.differs]) list.sort((a, b) => a - b);
      if (!(await exists('games', g.id))) continue;
      await save(CHECKS, file);
      s.status.done++;
    }
  } catch (e) {
    s.status.error = e instanceof Error ? e.message : String(e);
  } finally {
    for (const e of engines) e.close();
    s.status.running = false;
  }
}

/** The move the player played in a mistake position, as uci (null when it cannot be read). */
function playedUci(d: Drill): string | null {
  try {
    const m = new Chess(d.fen).move(d.playedSan);
    return m.from + m.to + (m.promotion ?? '');
  } catch {
    return null;
  }
}

/** Step 2: every mistake position without an up-to-date deeper check. */
async function checkDrills(status: JobStatus, engines: CoachEngine[]): Promise<void> {
  // a retired position (its move is no longer costly) is neither checked nor counted
  const drills = (await readAll<Drill>('drills')).filter((d) => !d.retired);
  const have = new Map((await readAll<DrillCheck>(DRILL_CHECKS)).map((c) => [c.id, c]));
  const todo = drills.filter((d) => needsCheck(d, have.get(d.id)));
  status.drillsTotal = drills.length;
  status.drillsDone = drills.length - todo.length;
  let next = 0;
  await Promise.all(engines.map(async (engine) => {
    while (next < todo.length) {
      const d = todo[next++];
      let check: DrillCheck;
      try {
        const lines = await engine.analyse(d.fen, DRILL_CHECK.nodes, DRILL_CHECK.lines);
        check = drillVerdict(d, lines, playedUci(d), Date.now());
      } catch {
        continue; // tried again on the next scan
      }
      if (!(await exists('drills', d.id))) continue; // deleted meanwhile: nothing is saved for it
      await save(DRILL_CHECKS, check);
      status.drillsDone++;
    }
  }));
}
