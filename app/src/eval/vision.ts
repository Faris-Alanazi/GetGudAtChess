// Board vision practice in numbers: how often the player gets each look right (piece by piece), how fast they scan a
// move, their level, the moves to look at again, and how many of their real mistakes the looks would have shown.
import type { Color, GameAnalysis, GameRecord, LedgerEvent, ProfileSpeed, VisionAttempt, VisionLook } from '../contracts/types';
import { MISTAKE_LOSS } from '../contracts/config';
import { dangerOn } from '../core/vision';
import { eligibleGames } from './matrix';

export const LOOK_ORDER: VisionLook[] = ['attacks', 'danger', 'protection'];

export const LOOK_NAMES: Record<VisionLook, { n: number; short: string; question: string; hint: string }> = {
  attacks: {
    n: 1, short: 'Attacks', question: 'What does this move attack?',
    hint: 'Every piece the moved piece attacks where it now stands, and anything a piece behind it now attacks. A king in check counts.',
  },
  danger: {
    n: 2, short: 'Danger', question: 'What is in danger now, yours and theirs?',
    hint: 'Every piece the other side can take and come out ahead, with the whole trade played out: no protector, a protector that is pinned, more attackers than protectors, or attacked by something worth less.',
  },
  protection: {
    n: 3, short: 'Protection', question: 'What did this move protect, or leave with no protector?',
    hint: 'Every piece, yours or theirs, that just got its first protector or just lost its last one. A protector pinned to its king, or to something worth more behind it, does not count.',
  },
};

export interface VisionLevelDef { n: number; name: string; looks: VisionLook[]; under: number | null; goal: string }

export const VISION_LEVELS: VisionLevelDef[] = [
  { n: 1, name: 'Attacks', looks: ['attacks'], under: null, goal: 'Find everything a move attacks.' },
  { n: 2, name: 'Danger', looks: ['attacks', 'danger'], under: null, goal: 'Also find everything in danger, yours and theirs.' },
  { n: 3, name: 'Protection', looks: LOOK_ORDER, under: null, goal: 'Also find what got protected or lost its protector.' },
  { n: 4, name: 'Fast', looks: LOOK_ORDER, under: 10, goal: 'All three looks in under 10 seconds a move.' },
  { n: 5, name: 'Automatic', looks: LOOK_ORDER, under: 5, goal: 'All three looks in under 5 seconds a move.' },
];

/** Percent of pieces right that moves the player up a level. */
export const VISION_RIGHT = 85;
/** Answers of a look before its numbers count. */
export const VISION_MIN = 20;
/** The last answers of each look that count. */
const WINDOW = 40;
/** Whole scans (all three looks of one move) before the speed counts. */
const SCANS_MIN = 10;

/** One answer, piece by piece: what was right out of everything that could be. "Nothing" is one item. */
export function scoreOf(a: Pick<VisionAttempt, 'answer' | 'found' | 'wrong'>): { right: number; of: number } {
  if (a.answer === 0) return { right: a.wrong === 0 ? 1 : 0, of: 1 + a.wrong };
  return { right: a.found, of: a.answer + a.wrong };
}

export const isClean = (a: Pick<VisionAttempt, 'missed' | 'wrong'>): boolean => a.missed === 0 && a.wrong === 0;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface LookStats {
  answers: number;
  /** Percent of pieces right, over the player's last 40 answers of this look. */
  right: number | null;
  /** Typical seconds for this look. */
  seconds: number | null;
}

/** The player's numbers for one look, from the practice (not from games). */
export function lookStats(attempts: VisionAttempt[], look: VisionLook): LookStats {
  const last = attempts.filter((a) => a.look === look && a.source === 'drill').sort((a, b) => b.at - a.at).slice(0, WINDOW);
  let right = 0;
  let of = 0;
  for (const a of last) {
    const s = scoreOf(a);
    right += s.right;
    of += s.of;
  }
  return { answers: last.length, right: of ? (100 * right) / of : null, seconds: median(last.map((a) => a.ms / 1000)) };
}

/** The whole scan of a move (all three looks, one after the other): typical seconds over the player's last 20 scans. */
export function scanSeconds(attempts: VisionAttempt[]): { seconds: number | null; n: number } {
  const byMove = new Map<string, VisionAttempt[]>();
  for (const a of attempts) {
    if (a.source !== 'drill') continue;
    // the same move scanned in one sitting: same game and move, within ten minutes
    const key = `${a.gameId}:${a.ply}:${Math.floor(a.at / 600_000)}`;
    byMove.set(key, [...(byMove.get(key) ?? []), a]);
  }
  const scans = [...byMove.values()]
    .filter((list) => LOOK_ORDER.every((l) => list.some((a) => a.look === l)))
    .map((list) => ({ at: Math.max(...list.map((a) => a.at)), s: list.reduce((t, a) => t + a.ms, 0) / 1000 }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);
  return { seconds: median(scans.map((x) => x.s)), n: scans.length };
}

export interface VisionLevel {
  /** The level the player practises at now, 1..5. */
  level: number;
  name: string;
  /** Levels done: 5 means everything is automatic. */
  passed: number;
  stats: Record<VisionLook, LookStats>;
  scan: { seconds: number | null; n: number };
  /** What the next step needs, in plain words. Empty when everything is done. */
  needs: string[];
}

/** The player's level, and what moving up needs. */
export function visionLevel(attempts: VisionAttempt[]): VisionLevel {
  const stats = {
    attacks: lookStats(attempts, 'attacks'),
    danger: lookStats(attempts, 'danger'),
    protection: lookStats(attempts, 'protection'),
  };
  const ok = (l: VisionLook) => stats[l].answers >= VISION_MIN && (stats[l].right ?? 0) >= VISION_RIGHT;
  const scan = scanSeconds(attempts);
  let passed = 0;
  if (ok('attacks')) passed = 1;
  if (passed === 1 && ok('danger')) passed = 2;
  if (passed === 2 && ok('protection')) passed = 3;
  if (passed === 3 && scan.n >= SCANS_MIN && scan.seconds !== null && scan.seconds < 10) passed = 4;
  if (passed === 4 && scan.seconds !== null && scan.seconds < 5) passed = 5;
  const level = Math.min(5, passed + 1);
  const def = VISION_LEVELS[level - 1];
  const needs: string[] = [];
  if (passed < 5) {
    const look = def.n <= 3 ? def.looks[def.looks.length - 1] : null;
    if (look) {
      const st = stats[look];
      needs.push(st.answers < VISION_MIN
        ? `Answer look ${LOOK_NAMES[look].n} (${LOOK_NAMES[look].short.toLowerCase()}) at least ${VISION_MIN} times. Now ${st.answers}.`
        : `Get ${VISION_RIGHT}% of the pieces right on look ${LOOK_NAMES[look].n} (${LOOK_NAMES[look].short.toLowerCase()}). Now ${Math.round(st.right ?? 0)}%.`);
    } else {
      needs.push(scan.n < SCANS_MIN
        ? `Do all three looks on at least ${SCANS_MIN} moves. Now ${scan.n}.`
        : `Do all three looks in under ${def.under} seconds a move. Now ${scan.seconds!.toFixed(1)} seconds.`);
    }
  }
  return { level, name: def.name, passed, stats, scan, needs };
}

export interface DueMove { gameId: string; ply: number; at: number }

/**
 * Moves to look at again: the player's latest answer on that move had a miss or a wrong tap, at least 20 hours ago.
 * A clean answer later clears it. Oldest first.
 */
export function dueMoves(attempts: VisionAttempt[], now: number): DueMove[] {
  const latest = new Map<string, VisionAttempt[]>();
  for (const a of [...attempts].sort((x, y) => x.at - y.at)) {
    if (a.source !== 'drill') continue;
    const key = `${a.gameId}:${a.ply}`;
    const list = (latest.get(key) ?? []).filter((x) => x.look !== a.look);
    latest.set(key, [...list, a]);
  }
  const out: DueMove[] = [];
  for (const list of latest.values()) {
    if (list.every(isClean)) continue;
    const at = Math.max(...list.map((a) => a.at));
    if (now - at >= 20 * 3600_000) out.push({ gameId: list[0].gameId, ply: list[0].ply, at });
  }
  return out.sort((a, b) => a.at - b.at);
}

export interface VisionCatches { games: number; mistakes: number; caught: number }

/**
 * Would the danger look have shown this mistake before the player made it? Counted only where it is plain:
 * a threat the player missed (one of the player's pieces was already in danger), a win the player missed (the winning move takes a piece
 * that was in danger), or a piece the player left (after the player's move one of the player's pieces was in danger).
 */
export function caughtByLooks(e: Pick<LedgerEvent, 'cause' | 'fenBefore' | 'bestUci' | 'ply'>, me: Color, a: GameAnalysis): boolean {
  if (e.cause === 'missed_threat') return dangerOn(e.fenBefore).some((d) => d.color === me);
  if (e.cause === 'missed_shot') {
    const to = e.bestUci?.slice(2, 4);
    return !!to && dangerOn(e.fenBefore).some((d) => d.color !== me && d.square === to);
  }
  if (e.cause === 'hung_piece' || e.cause === 'walked_into_tactic') {
    const m = a.moves.find((x) => x.ply === e.ply);
    return !!m && dangerOn(m.fenAfter).some((d) => d.color === me);
  }
  return false;
}

/** The player's big mistakes in their last games, and how many of them the looks would have shown them first. */
export function visionCatches(
  analyses: Record<string, GameAnalysis>, games: GameRecord[], speed: ProfileSpeed = 'all', last = 30,
): VisionCatches {
  const used = eligibleGames(games, analyses, speed).sort((a, b) => b.playedAt - a.playedAt).slice(0, last);
  let mistakes = 0;
  let caught = 0;
  for (const g of used) {
    const a = analyses[g.id];
    for (const e of a.ledger) {
      if (e.cost < MISTAKE_LOSS) continue;
      mistakes++;
      if (caughtByLooks(e, g.playerColor, a)) caught++;
    }
  }
  return { games: used.length, mistakes, caught };
}
