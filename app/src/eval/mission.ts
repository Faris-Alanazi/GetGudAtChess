// The one mission on "This week": picked from why he loses (eval/lossReport.ts), a realistic step below his own usual
// number, and checked by itself in his real games. It counts only the games after he got it, runs until a Monday, and with
// too few games it is neither met nor missed. Blitz and rapid each have their own number, never one for both.
import type { GameAnalysis, GameRecord, Mission, MissionKind } from '../contracts/types';
import { WEEK_THIN_GAMES } from '../contracts/config';
import { LOSS_MIN, kindOf, lossReport, monthsBack } from './lossReport';
import { allSkills, computeMatrix, eligibleGames } from './matrix';
import { habitFor } from './partWords';
import { mondayOf, weekIdOf } from './weekly';

type Speed = 'blitz' | 'rapid';
const SPEEDS: Speed[] = ['rapid', 'blitz'];
/** Fewer games than this in a mode before the mission: no usual number, so no target there. */
export const MISSION_GAMES = 15;
/** A week with fewer days left than this is too short: the mission takes the next week too. */
const DAYS_LEFT = 3;
const DAY = 86_400_000;

/** What is measured: the number of the Progress page (eval/matrix.ts), turned round where the page counts the good ones. */
const MEASURE: Record<MissionKind, { skill: string; flip: boolean; lower: boolean; digits: number }> = {
  unsafe: { skill: 'safety', flip: true, lower: true, digits: 1 },
  chances: { skill: 'punishing_mistakes', flip: false, lower: false, digits: 0 },
  clock: { skill: 'time_trouble', flip: true, lower: true, digits: 0 },
};

/** The number these games make together (every game counts the same); null when they say nothing about it. */
function numberOf(kind: MissionKind, list: GameRecord[], analyses: Record<string, GameAnalysis>, speed: Speed): number | null {
  if (!list.length) return null;
  const v = allSkills(computeMatrix(list, analyses, { speed, weighted: false })).find((s) => s.id === MEASURE[kind].skill)?.value ?? null;
  return v === null ? null : MEASURE[kind].flip ? 100 - v : v;
}

/** A step he can make in a week: about a tenth fewer unsafe moves, 5 more of their mistakes used, 1 game in 10 less in time trouble. */
export function nextTarget(kind: MissionKind, usual: number): number {
  if (kind === 'unsafe') return Math.max(0.5, Math.floor((usual * 0.9) / 0.5 + 1e-9) * 0.5);
  if (kind === 'chances') return Math.min(95, Math.ceil((usual + 5) / 5 - 1e-9) * 5);
  return Math.max(10, Math.round((usual - 10) / 10) * 10);
}

/** How many of his lost games of the last three months each kind of mission is about, the biggest first; `of`: all those games. */
function reasons(games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number): { counts: [MissionKind, number][]; of: number } {
  const r = lossReport(games, analyses, { speed: 'all', from: monthsBack(now, 3), to: now });
  const kinds = r.decided.map((x) => kindOf(x.why));
  const counts: [MissionKind, number][] = [
    // a threat he did not stop counts as an unsafe move in the number too
    ['unsafe', kinds.filter((k) => k === 'safe' || k === 'threat').length],
    ['chances', kinds.filter((k) => k === 'chance').length],
    ['clock', r.groups.find((g) => g.how === 'time')?.games.length ?? 0],
  ];
  return { counts: counts.sort((a, b) => b[1] - a[1]), of: r.lost.length };
}

/** The mission that begins now, or null when no mode has enough games to know his usual number. */
export function pickMission(games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number): Mission | null {
  const from = monthsBack(now, 3);
  const { counts, of } = reasons(games, analyses, now);
  const order: [MissionKind, number][] = of >= LOSS_MIN ? counts : [['unsafe', 0]];

  for (const [kind, n] of order) {
    const targets: Mission['targets'] = {};
    for (const speed of SPEEDS) {
      const list = eligibleGames(games, analyses, speed).filter((g) => g.playedAt >= from && g.playedAt < now);
      const usual = list.length >= MISSION_GAMES ? numberOf(kind, list, analyses, speed) : null;
      if (usual !== null) targets[speed] = { target: nextTarget(kind, usual), usual };
    }
    if (!Object.keys(targets).length) continue;
    const monday = mondayOf(now);
    const next = (weeks: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7 * weeks).getTime();
    const to = next(1) - now < DAYS_LEFT * DAY ? next(2) : next(1);
    return { id: weekIdOf(now), from: now, to, kind, targets, why: { n, of } };
  }
  return null;
}

export const running = (missions: Mission[], now: number): Mission | undefined => missions.find((m) => m.from <= now && now < m.to);

/** The mission of now: the one that runs, or a new one (`fresh`: it still has to be saved). */
export function missionNow(
  missions: Mission[], games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number,
): { mission: Mission; fresh: boolean } | null {
  const has = running(missions, now);
  if (has) return { mission: has, fresh: false };
  const mission = pickMission(games, analyses, now);
  return mission && { mission, fresh: true };
}

export interface MissionResult {
  speed: Speed;
  target: number;
  usual: number;
  games: number;
  value: number | null;
  /** none, few: too few games to say. on, off: how it goes while it runs. met, missed: how it went. */
  state: 'none' | 'few' | 'on' | 'off' | 'met' | 'missed';
}

/** How a mission goes, or went, in each mode it has a number for. */
export function missionResults(m: Mission, games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number): MissionResult[] {
  return SPEEDS.flatMap((speed): MissionResult[] => {
    const t = m.targets[speed];
    if (!t) return [];
    const list = eligibleGames(games, analyses, speed).filter((g) => g.playedAt >= m.from && g.playedAt < m.to);
    const value = numberOf(m.kind, list, analyses, speed);
    const { digits, lower } = MEASURE[m.kind];
    // judged as it is shown: "4.0" is not over 4
    const shown = value === null ? null : Number(value.toFixed(digits));
    const good = shown !== null && (lower ? shown <= t.target : shown >= t.target);
    const over = now >= m.to;
    const state = !list.length || shown === null ? 'none'
      : list.length < WEEK_THIN_GAMES ? 'few'
        : over ? (good ? 'met' : 'missed') : good ? 'on' : 'off';
    return [{ speed, ...t, games: list.length, value, state }];
  });
}

// ---------- the words ----------

const NAMES: Record<MissionKind, string> = { unsafe: 'Fewer unsafe moves', chances: 'Use their mistakes', clock: 'Keep more time' };
export const missionName = (kind: MissionKind): string => NAMES[kind];

const plain = (v: number) => String(Number(v.toFixed(1)));

/** What to reach in one mode, behind its name: "at most 4.5 unsafe moves in 100". */
export function missionGoal(kind: MissionKind, target: number): string {
  if (kind === 'unsafe') return `at most ${plain(target)} unsafe move${target === 1 ? '' : 's'} in 100`;
  if (kind === 'chances') return `use at least ${plain(target)} in 100 of their mistakes`;
  return `very low on time in at most ${plain(target / 10)} of 10 games`;
}

/** His number, as the goal counts it: "2.1", "58 in 100", "2 of 10". */
export function missionNumber(kind: MissionKind, value: number): string {
  if (kind === 'unsafe') return value.toFixed(1);
  if (kind === 'chances') return `${Math.round(value)} in 100`;
  return `${plain(value / 10)} of 10`;
}

/** "4 games, 2.1" */
export function soFar(kind: MissionKind, r: Pick<MissionResult, 'games' | 'value'>): string {
  const n = `${r.games} game${r.games === 1 ? '' : 's'}`;
  return r.value === null ? n : `${n}, ${missionNumber(kind, r.value)}`;
}

/** Why it is this mission, in one sentence. */
export function missionWhy(m: Pick<Mission, 'kind' | 'why'>): string {
  const { n, of } = m.why;
  if (!n) return 'You have too few lost games to choose from your own reasons yet, so it begins with the basics: safe moves.';
  const lost = `${n} of your ${of} lost games in the last 3 months`;
  if (m.kind === 'unsafe') return `A move that was not safe, or a threat you did not stop, decided ${lost}.`;
  if (m.kind === 'chances') return `A chance you missed decided ${lost}.`;
  return `In ${lost} your time ran out while your position was still fine.`;
}

/**
 * The same sentence with the numbers of today. A mission keeps the numbers of the day he got it, while the page beside it
 * counts his lost games up to now: two totals for one thing would look like a mistake.
 */
export function missionReason(m: Mission, games: GameRecord[], analyses: Record<string, GameAnalysis>, now: number): string {
  const { counts, of } = reasons(games, analyses, now);
  const n = counts.find(([kind]) => kind === m.kind)![1];
  return missionWhy(m.why.n && n ? { kind: m.kind, why: { n, of } } : m);
}

/** The one thing to do in every game. */
export const MISSION_HABIT: Record<MissionKind, string> = {
  unsafe: habitFor('safe.into_take'),
  chances: habitFor('chance.fork'),
  clock: 'When two moves look equally good, play one of them. Keep your time for the moves that matter.',
};
