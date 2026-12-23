// Strong, OK or Needs work: every skill against a yardstick, so the page can say what the player does well and what not.
// For most skills the yardstick is the players the player faced, in the same games: their side of every game is worked
// out with the same rules as the player's (core/opponent.ts), so both numbers are counted the same way.
// A few skills compare with an even result (50 out of 100), or with the player's own other games, because comparing
// them with the opponents would not be fair. A verdict is only given when the gap is bigger than chance
// could make it (two standard errors), and never for a gap under 3 points.
import type { GameAnalysis, GameRecord, Matrix, ProfileSpeed, SkillScore, Umbrella, Verdict, Yardstick } from '../contracts/types';
import { MIN_EVENTS } from '../contracts/config';
import { isCounted, mirrorAnalysis, mirrorGame } from '../core/opponent';
import type { Book } from '../core/openings';
import { allSkills, computeMatrix, eligibleGames } from './matrix';

type How = { kind: 'peers' } | { kind: 'even' } | { kind: 'self'; vs: string } | { kind: 'none'; why: string };

/** How each skill is judged. Every skill not listed is compared with the players the player faces. */
export const HOW_JUDGED: Record<string, How> = {
  // the player's winning chance after move 12 is 100 minus the opponent's, so the fair line is 50
  opening_result: { kind: 'even' },
  // who slipped first, and the score against equal players, mirror the opponent's number: 50 is the line
  first_mistake: { kind: 'even' },
  vs_strength: { kind: 'even' },
  // compared with the player's own other games
  tilt: { kind: 'self', vs: 'Other games' },
  session_length: { kind: 'self', vs: 'Games 1 to 3 of a sitting' },
  // no fair yardstick
  checkmating: { kind: 'none', why: 'The engine looked deeper at your chances to checkmate than at theirs, so the two numbers are not counted the same way.' },
  first_move_white: { kind: 'none', why: 'Every opponent is a different person, so there is no fair number to compare with. Your plan says one way to start.' },
  steady_play: { kind: 'none', why: 'Every opponent is a different person, so there is no fair number to compare with.' },
};

/** The smallest gap that can ever count, in points out of 100. */
export const MIN_GAP = 3;

export const YARD_LABEL: Record<Yardstick['kind'], string> = {
  peers: 'The players you face',
  even: 'An even result',
  self: 'Your other games',
};

export interface PeersResult {
  /** The same skills for the players the player faced, or null while their side is still being worked out. */
  matrix: Matrix | null;
  done: number;
  total: number;
}

/**
 * The players the player faced, as one matrix: their side of the same games, with the same weights. It waits until
 * every game is counted with the current rules (core/opponent.ts isCounted), so the two sides are never compared
 * across two sets of rules while the recount after a rules change runs. `book`: the list of known openings, so that
 * their book moves are left out of their slips as the player's are (pass the same book as to the player's matrix).
 */
export function peersMatrix(
  games: GameRecord[], analyses: Record<string, GameAnalysis>, speed: ProfileSpeed, book?: Book | null,
): PeersResult {
  const eligible = eligibleGames(games, analyses, speed);
  const ready = eligible.filter((g) => isCounted(analyses[g.id]));
  if (!eligible.length || ready.length < eligible.length) return { matrix: null, done: ready.length, total: eligible.length };
  const mirrored: Record<string, GameAnalysis> = {};
  for (const g of ready) mirrored[g.id] = mirrorAnalysis(analyses[g.id])!;
  return { matrix: computeMatrix(ready.map(mirrorGame), mirrored, { speed, book }), done: ready.length, total: eligible.length };
}

/** Standard error of a rate given in percent over n examples. */
const rateSe = (pct: number, n: number): number => (n > 0 ? Math.sqrt(((pct / 100) * (1 - pct / 100)) / n) * 100 : 0);

function judge(s: SkillScore, yard: Yardstick, yardSe: number): SkillScore {
  const margin = Math.max(MIN_GAP, 2 * Math.sqrt((s.se ?? 0) ** 2 + yardSe ** 2));
  const gap = (s.value as number) - (yard.value as number);
  const verdict: Verdict = gap >= margin ? 'strong' : gap <= -margin ? 'needs_work' : 'ok';
  return { ...s, yardstick: { ...yard, margin }, verdict };
}

/** One skill with its yardstick and verdict. */
function judgeSkill(s: SkillScore, peers: Map<string, SkillScore> | null): SkillScore {
  const how = HOW_JUDGED[s.id] ?? { kind: 'peers' };
  if (how.kind === 'none') return { ...s, verdict: null, noVerdict: 'no_yardstick', noVerdictWhy: how.why };
  if (s.value === null || s.status !== 'ok') return { ...s, verdict: null, noVerdict: 'few_examples' };
  if (how.kind === 'even') return judge(s, { kind: 'even', label: YARD_LABEL.even, value: 50, n: 0 }, 0);
  if (how.kind === 'self') {
    const other = s.breakdown?.find((b) => b.label === how.vs);
    if (!other || other.n < MIN_EVENTS.headline) return { ...s, verdict: null, noVerdict: 'few_examples' };
    return judge(s, { kind: 'self', label: how.vs, value: other.value, n: other.n }, rateSe(other.value, other.n));
  }
  if (!peers) return { ...s, verdict: null, noVerdict: 'not_ready' };
  const p = peers.get(s.id);
  if (!p || p.value === null || p.status !== 'ok') return { ...s, verdict: null, noVerdict: 'few_examples' };
  return judge(s, { kind: 'peers', label: YARD_LABEL.peers, value: p.value, n: p.n }, p.se ?? 0);
}

/** The player's matrix with a yardstick and a verdict on every skill. `peers` null: the peer comparisons are not ready. */
export function withVerdicts(mine: Matrix, peers: Matrix | null): Matrix {
  const byId = peers ? new Map(allSkills(peers).map((s) => [s.id, s])) : null;
  return { ...mine, umbrellas: mine.umbrellas.map((u) => ({ ...u, skills: u.skills.map((s) => judgeSkill(s, byId)) })) };
}

/** How far past the line a skill is, in margins: above 1 is a clear strength, below -1 a clear weakness. */
export function verdictStrength(s: SkillScore): number {
  const y = s.yardstick;
  if (!y || y.value === null || s.value === null || !y.margin) return 0;
  return (s.value - y.value) / y.margin;
}

/** The player's clearest strengths, best first. */
export function strengths(m: Matrix, limit = 3): SkillScore[] {
  return allSkills(m).filter((s) => s.verdict === 'strong').sort((a, b) => verdictStrength(b) - verdictStrength(a)).slice(0, limit);
}

/** The player's clearest weaknesses, weakest first. */
export function weaknesses(m: Matrix, limit = 3): SkillScore[] {
  return allSkills(m).filter((s) => s.verdict === 'needs_work').sort((a, b) => verdictStrength(a) - verdictStrength(b)).slice(0, limit);
}

/** How many skills of a group got each verdict. */
export function verdictCounts(u: Umbrella): { strong: number; ok: number; needs_work: number; none: number } {
  const c = { strong: 0, ok: 0, needs_work: 0, none: 0 };
  for (const s of u.skills) {
    if (s.verdict === 'strong') c.strong++;
    else if (s.verdict === 'ok') c.ok++;
    else if (s.verdict === 'needs_work') c.needs_work++;
    else c.none++;
  }
  return c;
}

/** "2 strong, 4 OK, 3 need work" in plain words. */
export function verdictLine(u: Umbrella): string {
  const c = verdictCounts(u);
  const parts: string[] = [];
  if (c.strong) parts.push(`${c.strong} strong`);
  if (c.ok) parts.push(`${c.ok} OK`);
  if (c.needs_work) parts.push(`${c.needs_work} ${c.needs_work === 1 ? 'needs' : 'need'} work`);
  if (!parts.length) return 'Not enough games to judge yet';
  return parts.join(', ');
}

export const VERDICT_WORDS: Record<Verdict, string> = { strong: 'Strong', ok: 'OK', needs_work: 'Needs work' };
