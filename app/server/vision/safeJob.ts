// Fills the stock of "Safe or not?" rounds (step 3 of the background job, server/vision/job.ts). Always in pairs: a move
// of his that was not safe, and a safe one that looks just as risky. His costliest kinds and newest games come first, and it
// stops when enough rounds wait to be asked. Every position it has looked at is saved, also one that is not certain, so
// no engine time is ever spent twice; everything is looked at again when the rules change (SAFE_VERSION).
import type { GameAnalysis, GameRecord, SpotId } from '../../src/contracts/types';
import { recentSpots } from '../../src/eval/spots';
import { candidatesOf, partnersFor, roundId, SAFE_ROUNDS, SAFE_VERSION, type Candidate, type SafeCheck } from '../../src/trainer/safe';
import type { SafeRound, TrainerAnswer } from '../../src/trainer/types';
import { exists, gamesAndAnalyses, readAll, save } from '../coach/data';
import type { CoachEngine } from '../coach/nodeEngine';
import { checkNotSafe, checkSafe } from './safe';

/** Rounds that wait to be asked, half of them safe. */
export const SAFE_STOCK = 300;
/** Safe look-alikes tried for one move that was not safe. */
const PARTNERS = 6;
/** A kind of mistake in a game counts half as much 100 games later. */
const HALF_GAMES = 100;

export interface SafeStatus { safeReady: number; safeWaiting: number }

type Found = ReturnType<typeof candidatesOf>;
/** What the games hold, worked out once per game and analysis (it takes some seconds for all of them). */
const KEY = Symbol.for('chess-coach.safe-candidates');
type G = typeof globalThis & { [KEY]?: Map<string, { stamp: string; found: Found }> };
const cache = ((globalThis as G)[KEY] ??= new Map());

async function candidates(games: GameRecord[], analyses: Record<string, GameAnalysis>): Promise<Found> {
  const out: Found = { bad: [], fine: [] };
  for (const g of games) {
    const a = analyses[g.id];
    if (!a?.moves?.length || !a.ledger) continue;
    const stamp = `${a.analysedAt}:${a.eventsVersion}:${a.ledger.length}`;
    let had = cache.get(g.id);
    if (had?.stamp !== stamp) {
      had = { stamp, found: candidatesOf(g, a) };
      cache.set(g.id, had);
      // the app's own requests go first
      await new Promise((r) => setImmediate(r));
    }
    out.bad.push(...had.found.bad);
    out.fine.push(...had.found.fine);
  }
  return out;
}

/** The moves that were not safe, the most useful first: what the kind costs him now, less for every game played since. */
export function byUse(bad: Candidate[], games: GameRecord[], share: Partial<Record<SpotId, number>>): Candidate[] {
  const age = new Map([...games].sort((a, b) => b.playedAt - a.playedAt).map((g, i) => [g.id, i]));
  const use = (c: Candidate) => (share[c.spot!] ?? 0.1) * 0.5 ** ((age.get(c.gameId) ?? 0) / HALF_GAMES);
  return bad.map((c) => ({ c, use: use(c) })).sort((a, b) => b.use - a.use || a.c.ply - b.c.ply).map((x) => x.c);
}

/** The same move in the same position, in whichever game: asked once. */
const placeOf = (x: { fen: string; uci: string }): string => `${x.fen.split(' ').slice(0, 4).join(' ')} ${x.uci}`;

export async function fillSafeRounds(status: SafeStatus, engines: CoachEngine[], stock = SAFE_STOCK): Promise<void> {
  const { games, analyses } = await gamesAndAnalyses();
  const saved = (await readAll<SafeCheck>(SAFE_ROUNDS)).filter((c) => c.version === SAFE_VERSION);
  const asked = new Set((await readAll<TrainerAnswer>('trainer_answers')).filter((a) => a.kind === 'safe').map((a) => a.itemId));
  const open = saved.flatMap((c) => (c.round && !asked.has(c.id) ? [c.round] : []));
  let ready = open.length;
  let notSafe = open.filter((r) => !r.safe).length;
  status.safeReady = ready;
  status.safeWaiting = 0;
  if (notSafe >= stock / 2) return;

  const known = new Set(saved.map((c) => c.id));
  const places = new Set(saved.flatMap((c) => (c.round ? [placeOf(c.round)] : [])));
  const { bad, fine } = await candidates(games, analyses);
  const share = Object.fromEntries(recentSpots(games, analyses, { speed: 'all' }).map((s) => [s.spot, s.share]));
  const todo = byUse(bad.filter((c) => !known.has(roundId(c))), games, share);
  let next = 0;
  const count = () => { status.safeReady = ready; status.safeWaiting = Math.max(0, Math.min(todo.length - next, stock / 2 - notSafe)); };
  count();

  /** Saves what came out of one look; false when the game was deleted meanwhile (nothing is saved for it then). */
  async function keep(c: Candidate, result: SafeRound | string): Promise<boolean> {
    if (!(await exists('games', c.gameId))) return false;
    const check: SafeCheck = { id: roundId(c), version: SAFE_VERSION, checkedAt: Date.now(), ...(typeof result === 'string' ? { why: result } : { round: result }) };
    await save(SAFE_ROUNDS, check);
    return true;
  }

  await Promise.all(engines.map(async (engine) => {
    while (next < todo.length && notSafe < stock / 2) {
      const c = todo[next++];
      count();
      const partners = partnersFor(c, fine, known).filter((p) => !places.has(placeOf(p)));
      if (places.has(placeOf(c))) { await keep(c, 'the same move as in another game'); continue; }
      if (!partners.length) { await keep(c, 'no safe move looks like it'); continue; }
      let round: SafeRound | string;
      try {
        round = await checkNotSafe(engine, c);
      } catch {
        continue; // tried again at the next round of the job
      }
      if (typeof round === 'string') { await keep(c, round); continue; }
      // its partner: the first look-alike that is certain. Without one the pair is not used, or its looks would give it away.
      let partner: SafeRound | null = null;
      for (const p of partners.slice(0, PARTNERS)) {
        if (known.has(roundId(p))) continue; // another engine has just taken it
        known.add(roundId(p));
        try {
          const r = await checkSafe(engine, p, c.spot);
          if (await keep(p, r) && typeof r !== 'string') { partner = r; break; }
        } catch {
          known.delete(roundId(p));
        }
      }
      if (!partner) { await keep(c, 'no safe move looks like it'); continue; }
      if (!(await keep(c, round))) continue;
      places.add(placeOf(round)).add(placeOf(partner));
      notSafe++;
      ready += 2;
      count();
    }
  }));
  status.safeReady = ready;
  status.safeWaiting = 0;
}
