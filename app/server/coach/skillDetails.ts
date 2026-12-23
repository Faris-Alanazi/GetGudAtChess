// One number of the player's game in full (get_skill_details): what it means, what it is compared with and the verdict, the details
// behind it, and its last weeks. It is found by the name of the skill and by the words the Progress page has for it.
import type { ScoreUnit, SkillScore } from '../../src/contracts/types';
import { skillHistory } from '../../src/eval/history';
import { allSkills, computeMatrix } from '../../src/eval/matrix';
import { COUNTS } from '../../src/eval/names';
import { PARTS } from '../../src/eval/parts';
import { VERDICT_WORDS, peersMatrix, withVerdicts } from '../../src/eval/verdict';
import type { Saved } from './findGames';

/** A number in its unit, the way the Progress page writes it. */
function fmt(v: number | null | undefined, unit: ScoreUnit): string {
  if (v === null || v === undefined || !isFinite(v)) return '–';
  if (unit === 'percent') return `${Math.round(v)}%`;
  if (unit === 'points') return `${Math.round(v)} out of 100`;
  if (unit === 'seconds') return `${v.toFixed(1)} s`;
  if (unit === 'per100moves') return `${v.toFixed(1)} per 100 moves`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

const plain = (s: string) => s.trim().toLowerCase();
/** The one that is meant: its own name, what it counts, or the part of the game it is the first number of; else a piece of one of these. */
function meant(all: SkillScore[], asked: string): SkillScore | undefined {
  const want = plain(asked);
  const names = (s: SkillScore) => [s.id, s.name, COUNTS[s.id] ?? '', ...PARTS.filter((p) => p.main === s.id).map((p) => p.name)].map(plain);
  return all.find((s) => names(s).includes(want)) ?? (want ? all.find((s) => names(s).some((n) => n.includes(want))) : undefined);
}

export function skillDetails({ games, analyses, book }: Saved, nameOrId: string): Record<string, unknown> {
  const m = withVerdicts(computeMatrix(games, analyses, { speed: 'all', book }), peersMatrix(games, analyses, 'all', book).matrix);
  const s = meant(allSkills(m), nameOrId);
  if (!s) return { error: `No skill called "${nameOrId}". Skills: ${allSkills(m).map((x) => x.name).join(', ')}.` };
  const weeks = skillHistory(games, analyses, 'all', s.id).slice(-8);
  return {
    skill: s.name,
    what_it_means: s.help,
    ...(COUNTS[s.id] ? { counts: COUNTS[s.id] } : {}),
    him: fmt(s.value, s.unit),
    likely_between: s.low !== undefined && s.high !== undefined ? `${Math.round(s.low)}% and ${Math.round(s.high)}%` : undefined,
    examples: s.n,
    compared_with: s.yardstick ? `${s.yardstick.label}: ${fmt(s.yardstick.value, s.unit)}` : undefined,
    verdict: s.verdict ? VERDICT_WORDS[s.verdict] : `none (${s.noVerdictWhy ?? s.noVerdict})`,
    details: s.breakdown?.map((b) => `${b.label}: ${fmt(b.value, b.unit)}`),
    last_weeks: weeks.map((w) => `${w.weekId}: ${fmt(w.value, s.unit)} (${w.n} examples)`),
  };
}
