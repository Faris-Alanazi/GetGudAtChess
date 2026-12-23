// What the coach knows about him beyond the game on the board: how often a kind of mistake comes up in his latest games,
// another position of his with the same mistake, and how he was thinking, counted over all his lessons.
import type { GameAnalysis, GameRecord, SpotId } from '../../contracts/types';
import { focusGames, recentGames, recentSpots, SPOTS } from '../../eval/spots';
import type { Thinking } from './judge';
import type { LessonRecord } from './store';
import { allMoments, momentId, weight, type LessonMoment } from './moments';
import type { HabitFacts } from './talk';

export interface SpotCounts {
  games: number;
  /** The kind that costs him the most now, and the three costliest: a lesson likes to stop at those. */
  first: SpotId | null;
  top: SpotId[];
  n: Partial<Record<SpotId, number>>;
}

/** How often each kind came up in his latest 100 counted games, and the ones that cost him the most now. */
export function spotCounts(games: GameRecord[], analyses: Record<string, GameAnalysis>): SpotCounts {
  const spots = recentSpots(games, analyses, { speed: 'all' });
  const top = spots.filter((s) => s.info.named).slice(0, 3).map((s) => s.spot);
  return {
    games: focusGames(games, analyses),
    first: top[0] ?? null,
    top,
    n: Object.fromEntries(spots.map((s) => [s.spot, s.n])),
  };
}

export function habitFacts(m: Pick<LessonMoment, 'spot'>, again: number, c: SpotCounts): HabitFacts | null {
  // "other ways" and "weaker moves" are not one habit: how often they came up tells him nothing
  if (!m.spot || !SPOTS[m.spot].named || !c.games) return null;
  const n = c.n[m.spot] ?? 0;
  return { n, games: c.games, first: c.first === m.spot && n >= 3, again };
}

/** Fewer than this many points lost teaches the kind less clearly. */
const CLEAR = 15;
/** Only the costliest games with this kind of mistake are looked at: enough to choose from, and it stays quick. */
const LOOKED_AT = 12;

/** "One more like it": a position from another game of his with the same kind of mistake and the same question to answer. */
export function oneMoreLike(m: LessonMoment, games: GameRecord[], analyses: Record<string, GameAnalysis>, seen: ReadonlySet<string>): LessonMoment | null {
  if (!m.spot || !m.ask) return null;
  let best: { x: LessonMoment; w: number } | null = null;
  const worth = (g: GameRecord): number => Math.max(0, ...(analyses[g.id]?.ledger ?? [])
    .filter((e) => e.spot === m.spot && e.cost >= CLEAR && !seen.has(momentId({ gameId: g.id, ply: e.ply }))).map((e) => e.cost));
  const like = recentGames(games, analyses).filter((g) => g.id !== m.gameId).map((g) => ({ g, cost: worth(g) }))
    .filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost);
  for (const [k, { g }] of like.entries()) {
    if (best && k >= LOOKED_AT) break;
    for (const x of allMoments(g, analyses[g.id])) {
      if (x.spot !== m.spot || x.ask !== m.ask || x.cost < CLEAR || seen.has(momentId(x))) continue;
      // the clearest one first: what the board can say, worth many points, from a game that was still open
      const w = weight({ ...x, decided: false });
      if (!best || w > best.w) best = { x: { ...x, decided: false }, w };
    }
  }
  return best?.x ?? null;
}

export interface ThinkingHabit { kind: Thinking; n: number; of: number }

/** How he was thinking over his lessons, most frequent first; `of`: the moments where his answers said something. */
export function thinkingOver(records: readonly LessonRecord[]): ThinkingHabit[] {
  const by = new Map<Thinking, number>();
  for (const r of records) for (const x of r.runs) if (x.thinking) by.set(x.thinking, (by.get(x.thinking) ?? 0) + 1);
  const of = [...by.values()].reduce((s, n) => s + n, 0);
  return [...by].map(([kind, n]) => ({ kind, n, of })).sort((a, b) => b.n - a.n);
}

/** Found by himself, over all lessons: how many of the moments he was asked about. */
export function foundOver(records: readonly LessonRecord[]): { found: number; asked: number } {
  const xs = records.flatMap((r) => r.runs).filter((x) => x.found);
  return { asked: xs.length, found: xs.filter((x) => x.found !== 'shown').length };
}
