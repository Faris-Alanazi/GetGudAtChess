// A skill week by week: one point per week that has games and a value for that skill.
import type { GameAnalysis, GameRecord, ProfileSpeed, ScoreUnit } from '../contracts/types';
import { MIN_PHASE_WEEK_MOVES } from '../contracts/config';
import { allSkills, computeMatrix, eligibleGames } from './matrix';
import { mondayOf, weekIdOf } from './weekly';

export interface SkillPoint {
  weekId: string;
  from: number;          // Monday 00:00 of that week
  value: number;
  low?: number;          // 90% range, for percent rates
  high?: number;
  n: number;             // examples behind this week's value
  early: boolean;        // fewer examples than the minimum
}

export interface SkillSeries {
  skillId: string;
  name: string;
  unit: ScoreUnit;
  higherIsBetter: boolean;
  points: SkillPoint[];  // oldest first
}

/** Every skill's weekly series at once (one matrix per week), keyed by skill id. */
function allSkillHistories(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed,
): Record<string, SkillSeries> {
  const groups = new Map<number, GameRecord[]>();
  for (const g of eligibleGames(games, analyses, speed)) {
    const key = mondayOf(g.playedAt).getTime();
    const list = groups.get(key) ?? [];
    list.push(g);
    groups.set(key, list);
  }
  const out: Record<string, SkillSeries> = {};
  for (const from of [...groups.keys()].sort((a, b) => a - b)) {
    const m = computeMatrix(groups.get(from) as GameRecord[], analyses, { speed, weighted: false });
    for (const s of allSkills(m)) {
      const series = (out[s.id] ??= { skillId: s.id, name: s.name, unit: s.unit, higherIsBetter: s.higherIsBetter, points: [] });
      if (s.value === null || !isFinite(s.value) || s.n <= 0 || s.status === 'none') continue;
      // a part-of-game accuracy from a handful of moves is mostly luck: no point for that week
      if (s.moves !== undefined && s.moves < MIN_PHASE_WEEK_MOVES) continue;
      const p: SkillPoint = { weekId: weekIdOf(from), from, value: s.value, n: s.n, early: s.status === 'early' };
      if (s.low !== undefined) p.low = s.low;
      if (s.high !== undefined) p.high = s.high;
      series.points.push(p);
    }
  }
  return out;
}

/** One value per week that has games for this skill, oldest first. Weeks with no examples are left out. */
export function skillHistory(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed, skillId: string,
): SkillPoint[] {
  return allSkillHistories(games, analyses, speed)[skillId]?.points ?? [];
}
