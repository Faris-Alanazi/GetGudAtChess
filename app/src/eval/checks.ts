// The routine before every move, in numbers: how often the player gets each measured part right, and how fast.
// The kinds are saved with every answer (CheckKind) and never change: their_move is Threat?, forcing is Chance?,
// my_move_safe is "Safe?" before letting go of the piece (the Threat? question asked about the player's own move,
// part of every step, never a question of its own), and spotting loose pieces is the thing to look for in all of them.
import type {
  CheckAttempt, CheckKind, GameAnalysis, GameRecord, LedgerEvent, ProfileSpeed, SkillScore, Umbrella,
} from '../contracts/types';
import { MIN_EVENTS, MISTAKE_LOSS } from '../contracts/config';
import { FRAMEWORK, FRAMEWORK_TITLE, SAFE_NAME, SAFE_QUESTION, type LineId } from '../framework/lines';
import { eligibleGames } from './matrix';
import { wilson } from './stats';

/** Every kind that is measured, in the order of the routine, then spotting loose pieces. */
export const CHECK_ORDER: CheckKind[] = ['their_move', 'forcing', 'my_move_safe', 'loose_pieces'];
/** The kinds the player asks before every move, in order: Threat?, Chance?, and Safe? before letting go of the piece. */
export const QUESTION_ORDER: CheckKind[] = ['their_move', 'forcing', 'my_move_safe'];

const lineOf = (id: LineId) => FRAMEWORK.find((l) => l.id === id)!;

/**
 * Plain names, in the words of the list "Before every move" (src/framework/lines.ts). `short` is the name ("Threat?"),
 * `question` the question after it, `title` the name used on its own (a heading, a skill). `n` is the question's
 * number in the list: null for Safe? (part of every step) and for loose pieces.
 */
export const CHECK_NAMES: Record<CheckKind, { n: number | null; short: string; question: string; title: string }> = {
  their_move: { n: lineOf('threat').n, short: lineOf('threat').name, question: lineOf('threat').question, title: lineOf('threat').name },
  forcing: { n: lineOf('chance').n, short: lineOf('chance').name, question: lineOf('chance').question, title: lineOf('chance').name },
  my_move_safe: {
    n: null, short: SAFE_NAME, question: SAFE_QUESTION.slice(SAFE_NAME.length + 1), title: `${SAFE_NAME} before letting go of the piece`,
  },
  loose_pieces: {
    n: null, short: 'Loose pieces', question: 'Pieces with no protector, yours and theirs.', title: 'Spotting loose pieces',
  },
};

/** The line under the questions: how to answer them (the board-vision looks, practised in Train, Board vision). */
export const LOOSE_LINE = 'Answer them with your three looks: what a move attacks, what is in danger, what lost its protector. Practise them in Train, Board vision.';

/** True for the kinds asked before every move, false for spotting loose pieces. */
export const isQuestion = (k: CheckKind): boolean => k !== 'loose_pieces';

/** 'the "Threat?" question', '"Safe?" before letting go of the piece' or 'spotting loose pieces', inside a sentence. */
export function checkInSentence(k: CheckKind): string {
  if (k === 'my_move_safe') return `"${SAFE_NAME}" before letting go of the piece`;
  return isQuestion(k) ? `the "${CHECK_NAMES[k].short}" question` : 'spotting loose pieces';
}

/** 'The "Threat?" question', 'Safe? before letting go of the piece' or 'Spotting loose pieces', for a heading or a skill. */
export function checkTitle(k: CheckKind): string {
  return isQuestion(k) && k !== 'my_move_safe' ? `The "${CHECK_NAMES[k].short}" question` : CHECK_NAMES[k].title;
}

/**
 * Only real per-question times count for speed. A stop in a game with the coach records a whole move's thinking time
 * (`untimed`), which says nothing about how fast the player answers one question.
 */
export const isTimed = (a: CheckAttempt): boolean => !a.untimed;

/** The goal for the whole routine (its measured parts and a look for loose pieces), in seconds. */
export const ROUTINE_GOAL_SECONDS = 5;
const WINDOW = 50;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const statusOf = (n: number): SkillScore['status'] => (n >= MIN_EVENTS.sub ? 'ok' : n > 0 ? 'early' : 'none');
const newestFirst = (a: CheckAttempt, b: CheckAttempt) => b.at - a.at;

function accuracySkill(kind: CheckKind, drills: CheckAttempt[]): SkillScore {
  const last = drills.slice(0, WINDOW);
  const n = last.length;
  const right = last.filter((a) => a.correct).length;
  const s: SkillScore = {
    id: `routine_${kind}_right`,
    name: `${checkTitle(kind)}: right answers`,
    help: `How often you get this right in practice rounds (your last ${WINDOW}). Higher is better.`,
    value: n ? (right / n) * 100 : null,
    unit: 'percent',
    n,
    status: statusOf(n),
    higherIsBetter: true,
  };
  if (n) {
    const r = wilson(right, n);
    s.low = r.low * 100;
    s.high = r.high * 100;
  }
  return s;
}

function speedSkill(kind: CheckKind, all: CheckAttempt[]): SkillScore {
  const last = all.filter(isTimed).slice(0, WINDOW);
  const m = median(last.map((a) => a.ms / 1000));
  return {
    id: `routine_${kind}_time`,
    name: `${checkTitle(kind)}: time`,
    help: 'Your typical time for this, in practice rounds. Lower is better.',
    value: m,
    unit: 'seconds',
    n: last.length,
    status: statusOf(last.length),
    higherIsBetter: false,
  };
}

/** The questions before every move: per kind a right-answers skill and a time skill, plus the time for the whole routine. */
export function checksUmbrella(attempts: CheckAttempt[]): Umbrella {
  const sorted = [...attempts].sort(newestFirst);
  const skills: SkillScore[] = [];
  const medians: (number | null)[] = [];
  const counts: number[] = [];
  for (const kind of CHECK_ORDER) {
    const mine = sorted.filter((a) => a.kind === kind);
    skills.push(accuracySkill(kind, mine.filter((a) => a.source === 'drill')));
    const sp = speedSkill(kind, mine);
    skills.push(sp);
    medians.push(sp.value);
    counts.push(sp.n);
  }
  const complete = medians.every((m) => m !== null);
  const n = complete ? Math.min(...counts) : 0;
  skills.push({
    id: 'routine_all_time',
    name: 'The whole routine: time',
    help: `Your typical time for every part of the routine, a look for loose pieces included, added up. The goal is under ${ROUTINE_GOAL_SECONDS} seconds.`,
    value: complete ? medians.reduce<number>((s, m) => s + (m ?? 0), 0) : null,
    unit: 'seconds',
    n,
    status: statusOf(n),
    higherIsBetter: false,
  });
  return { id: 'routine', name: FRAMEWORK_TITLE, skills };
}

// ---------- which question would have saved the player ----------

/**
 * The question that would have caught this mistake, or null when none would have. Since 22 November 2026 it never
 * answers "spotting loose pieces": that was a question with an exception rule.
 */
export function checkForMistake(e: Pick<LedgerEvent, 'cause' | 'fenBefore' | 'playedUci' | 'refutation'>): CheckKind | null {
  if (e.cause === 'allowed_mate') return 'my_move_safe';
  if (e.cause === 'missed_shot') return 'forcing';
  if (e.cause === 'missed_threat') return 'their_move';
  if (e.cause === 'hung_piece' || e.cause === 'walked_into_tactic') return 'my_move_safe';
  return null;
}

/**
 * The question to hint at for a practice position from the player's games, from its kind of mistake alone.
 * Null when no single question catches it (an endgame slip, a quiet mistake...).
 */
export function questionForCause(cause: LedgerEvent['cause']): CheckKind | null {
  if (cause === 'hung_piece' || cause === 'walked_into_tactic' || cause === 'allowed_mate') return 'my_move_safe';
  if (cause === 'missed_threat') return 'their_move';
  if (cause === 'missed_shot') return 'forcing';
  return null;
}

export interface SavedByCheck {
  games: number;                                             // games looked at
  rows: { kind: CheckKind; count: number; cost: number }[];  // in check order; cost = winning-chance points
  first: CheckKind | null;                                   // the check that would have saved the most points
}

/** Mistakes (10 points or more) in the player's last `last` analysed games, grouped by the check that would have caught them. */
export function savedByCheck(
  analyses: Record<string, GameAnalysis>, games: GameRecord[], speed: ProfileSpeed, last = 30,
): SavedByCheck {
  const used = eligibleGames(games, analyses, speed).sort((a, b) => b.playedAt - a.playedAt).slice(0, last);
  const rows = CHECK_ORDER.map((kind) => ({ kind, count: 0, cost: 0 }));
  for (const g of used) {
    for (const e of analyses[g.id].ledger) {
      if (e.cost < MISTAKE_LOSS) continue;
      const k = checkForMistake(e);
      if (!k) continue;
      const r = rows.find((x) => x.kind === k)!;
      r.count++;
      r.cost += e.cost;
    }
  }
  const top = [...rows].sort((a, b) => b.cost - a.cost || b.count - a.count)[0];
  return { games: used.length, rows, first: top && top.count > 0 ? top.kind : null };
}

// ---------- per-kind numbers ----------

export interface KindStats { right: number | null; answers: number; seconds: number | null; timed: number }

/** Per kind: percent right (last 50 drill answers) and typical seconds (last 50 timed answers). */
export function checkStats(attempts: CheckAttempt[]): Record<CheckKind, KindStats> {
  const sorted = [...attempts].sort(newestFirst);
  const out = {} as Record<CheckKind, KindStats>;
  for (const kind of CHECK_ORDER) {
    const mine = sorted.filter((a) => a.kind === kind);
    const drills = mine.filter((a) => a.source === 'drill').slice(0, WINDOW);
    const timed = mine.filter(isTimed).slice(0, WINDOW);
    out[kind] = {
      right: drills.length ? (drills.filter((a) => a.correct).length / drills.length) * 100 : null,
      answers: drills.length,
      seconds: median(timed.map((a) => a.ms / 1000)),
      timed: timed.length,
    };
  }
  return out;
}

/** How many questions of each kind a round gets: never fewer than two, the extra ones to the weakest kind. */
export function roundMix(attempts: CheckAttempt[], count = 12): Record<CheckKind, number> {
  const st = checkStats(attempts);
  const mix = Object.fromEntries(CHECK_ORDER.map((k) => [k, 2])) as Record<CheckKind, number>;
  let extra = Math.max(0, count - 8);
  if (!CHECK_ORDER.some((k) => st[k].answers > 0)) {
    CHECK_ORDER.forEach((k, i) => { mix[k] += Math.floor(extra / 4) + (i < extra % 4 ? 1 : 0); });
    return mix;
  }
  const weakest = [...CHECK_ORDER].sort(
    (a, b) => (st[a].right ?? 0) - (st[b].right ?? 0) || (st[b].seconds ?? 99) - (st[a].seconds ?? 99),
  );
  const most = Math.ceil(extra * 0.75);
  mix[weakest[0]] += most;
  extra -= most;
  mix[weakest[1]] += extra;
  return mix;
}

/** The weakest kind: lowest percent right, then slowest. Null before any practice round. */
export function weakestCheck(attempts: CheckAttempt[]): CheckKind | null {
  const st = checkStats(attempts);
  if (!CHECK_ORDER.some((k) => st[k].answers > 0)) return null;
  return [...CHECK_ORDER].sort(
    (a, b) => (st[a].right ?? 0) - (st[b].right ?? 0) || (st[b].seconds ?? 99) - (st[a].seconds ?? 99),
  )[0];
}

// ---------- levels ----------

export const LEVELS: { name: string; rule: string; under: number | null }[] = [
  { name: 'Learning', rule: 'Get the questions right. No clock yet.', under: null },
  { name: 'Steady', rule: 'The whole routine in under 10 seconds.', under: 10 },
  { name: 'Fast', rule: 'The whole routine in under 5 seconds.', under: 5 },
  { name: 'Automatic', rule: 'The whole routine in under 3 seconds.', under: 3 },
];
export const LEVEL_RIGHT = 85;
const LEVEL_MIN_ANSWERS = 5;

export interface RoutineLevel {
  level: number;                      // 0..3, index into LEVELS
  name: string;
  allRight: boolean;                  // every kind right 85% of the time, with 5 answers or more each
  totalSeconds: number | null;        // the four typical times added up
  next: { name: string; needs: string[] } | null;
}

/** The player's level for the whole routine, and what the next level needs, in plain words. */
export function routineLevel(attempts: CheckAttempt[]): RoutineLevel {
  const st = checkStats(attempts);
  const allRight = CHECK_ORDER.every((k) => st[k].answers >= LEVEL_MIN_ANSWERS && (st[k].right ?? 0) >= LEVEL_RIGHT);
  const secs = CHECK_ORDER.map((k) => st[k].seconds);
  const totalSeconds = secs.every((x) => x !== null) ? secs.reduce<number>((a, x) => a + (x ?? 0), 0) : null;
  let level = 0;
  if (allRight && totalSeconds !== null) {
    for (let i = 1; i < LEVELS.length; i++) if (totalSeconds < (LEVELS[i].under ?? 0)) level = i;
  }
  let next: RoutineLevel['next'] = null;
  if (level < LEVELS.length - 1) {
    const target = LEVELS[level + 1];
    const needs: string[] = [];
    if (!allRight) {
      const low = CHECK_ORDER.filter((k) => st[k].answers >= LEVEL_MIN_ANSWERS && (st[k].right ?? 0) < LEVEL_RIGHT)
        .sort((a, b) => (st[a].right ?? 0) - (st[b].right ?? 0));
      if (low.length) {
        const w = low[0];
        needs.push(`Get everything right ${LEVEL_RIGHT}% of the time. Now ${Math.round(st[w].right ?? 0)}% on ${checkInSentence(w)}.`);
      } else {
        needs.push(`Get everything right ${LEVEL_RIGHT}% of the time, over at least ${LEVEL_MIN_ANSWERS} answers of each kind.`);
      }
    }
    if (target.under !== null) {
      needs.push(
        totalSeconds === null
          ? `Run the whole routine in under ${target.under} seconds. Not timed yet for every part.`
          : `Run the whole routine in under ${target.under} seconds. Now ${totalSeconds.toFixed(1)} seconds.`,
      );
    }
    next = { name: target.name, needs };
  }
  return { level, name: LEVELS[level].name, allRight, totalSeconds, next };
}
