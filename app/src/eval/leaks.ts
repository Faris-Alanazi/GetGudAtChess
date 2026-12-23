import type { GameAnalysis, GameRecord, Leak, LeakCause, LedgerEvent, ProfileSpeed } from '../contracts/types';
import { RECENCY } from '../contracts/config';
import { eligibleGames, weightsFor } from './matrix';
import { LEAK_NAMES } from './names';

export function topLeaks(
  games: GameRecord[], analyses: Record<string, GameAnalysis>,
  opts: { speed: ProfileSpeed; weighted?: boolean; limit?: number },
): Leak[] {
  const eligible = eligibleGames(games, analyses, opts.speed);
  const W = weightsFor(eligible, opts.weighted ?? true, RECENCY.halfLifeGames);
  let totalW = 0;
  let totalCost = 0;
  const byCause = new Map<LeakCause, { cost: number; events: LedgerEvent[] }>();
  for (const g of eligible) {
    const w = W.get(g.id) ?? 1;
    totalW += w;
    for (const e of analyses[g.id].ledger) {
      const entry = byCause.get(e.cause) ?? { cost: 0, events: [] };
      entry.cost += w * e.cost;
      entry.events.push(e);
      byCause.set(e.cause, entry);
      totalCost += w * e.cost;
    }
  }
  const leaks: Leak[] = [...byCause.entries()].map(([cause, { cost, events }]) => {
    const recent = [...events].sort((a, b) => b.playedAt - a.playedAt || b.ply - a.ply).slice(0, 30);
    const examples = recent.sort((a, b) => b.cost - a.cost).slice(0, 3).map((e) => e.id);
    return {
      cause,
      name: LEAK_NAMES[cause].name,
      help: LEAK_NAMES[cause].help,
      costPerGame: totalW > 0 ? cost / totalW : 0,
      share: totalCost > 0 ? (100 * cost) / totalCost : 0,
      n: events.length,
      exampleEventIds: examples,
    };
  });
  leaks.sort((a, b) => b.costPerGame - a.costPerGame);
  return opts.limit !== undefined ? leaks.slice(0, opts.limit) : leaks;
}

export function findEvent(analyses: Record<string, GameAnalysis>, eventId: string): LedgerEvent | undefined {
  const gameId = eventId.slice(0, eventId.lastIndexOf(':'));
  const a = analyses[gameId];
  if (a) {
    const hit = a.ledger.find((e) => e.id === eventId);
    if (hit) return hit;
  }
  for (const an of Object.values(analyses)) {
    const hit = an.ledger.find((e) => e.id === eventId);
    if (hit) return hit;
  }
  return undefined;
}
