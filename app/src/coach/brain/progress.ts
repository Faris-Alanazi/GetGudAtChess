// What the coach says about his progress without any AI: the questions he can ask, and answers worked out from his games.
// Pure and tested. Every number is the one the Progress page shows, because both read the same reports: why he loses
// (eval/lossReport.ts), the parts of his game (eval/parts.ts), the road to his goal (eval/road.ts), and what his training did
// (eval/training.ts). Nothing is said that those do not prove.
import type { GameAnalysis, GameRecord, Settings, SpotId, VisionAttempt } from '../../contracts/types';
import type { Book } from '../../core/openings';
import { addMonths } from '../../eval/forecast';
import { GOAL_SPEEDS, goalsOf } from '../../eval/goal';
import { LOSS_MIN, lossHeadline, lossReport, monthsBack, type LossReport } from '../../eval/lossReport';
import { KIND_HELP, LOSS_NAME } from '../../eval/lossWords';
import { MISSION_HABIT } from '../../eval/mission';
import { SUMMARY_MIN_GAMES, mostPlayed, type MonthlySpeed } from '../../eval/monthly';
import { things } from '../../eval/monthWords';
import { myParts, type PartChange, type PartsReport } from '../../eval/parts';
import { changeLine, changeWords, habitFor, lower, monthWord, mostlyUnknown, nothingWell, numberLine, whatItDid, workingLine } from '../../eval/partWords';
import { AHEAD_MONTHS, likelyAt, needWords, noForecast, paceWords, perMonthWords, roadFor, type Road } from '../../eval/road';
import { focusGames, spotsWaiting } from '../../eval/spots';
import { trainedKinds, trainedName, trainingEffects, type Effect } from '../../eval/training';
import type { RushRun } from '../../rush/types';
import { DAY_MS } from '../../trainer/day';
import type { TrainerAnswer } from '../../trainer/types';

export type ReadyId = 'all' | 'lose' | 'work' | 'better' | 'goal' | 'good';
/** `ask`: the question as he would say it. `says`: the answer, one line each (2 to 4; 'all': up to 7), the important one first. */
export interface ReadyAnswer { id: ReadyId; ask: string; says: string[] }

export interface ProgressData {
  games: GameRecord[];
  analyses: Record<string, GameAnalysis>;
  /** His goals are in them. */
  settings: Partial<Settings>;
  now: number;
  /** The known openings, null without them. Wait until they are read (store/book.ts): the numbers of the page count with them. */
  book: Book | null;
  /** What he trained: his rushes, the trainer's answers and Board vision. Without them nothing is said about his training. */
  runs?: RushRun[];
  answers?: TrainerAnswer[];
  looks?: VisionAttempt[];
}

/** What the answers are made of. */
export interface Facts {
  /** The lost games of the last three months, as "Why do I lose?" begins. */
  lost: LossReport;
  parts: PartsReport;
  /** One for each mode, in the order of the page. */
  roads: Road[];
  /** Blitz or rapid, whichever he plays more: the mode the page begins with. */
  usual: MonthlySpeed;
  effects: { name: string; verdict: Effect['verdict'] }[];
  /** How many of his latest games the mistakes are counted in. */
  recent: number;
  /** Saved games that are still being counted again with the current rules. */
  waiting?: number;
}

function factsOf(d: ProgressData): Facts {
  const { games, analyses, now } = d;
  const goals = goalsOf(d.settings);
  const kinds = trainedKinds(d.runs ?? [], d.answers ?? [], d.looks ?? []);
  return {
    lost: lossReport(games, analyses, { speed: 'all', from: monthsBack(now, 3) }),
    parts: myParts(games, analyses, now, d.book),
    roads: GOAL_SPEEDS.map((speed) => roadFor(games, goals, speed, now)),
    usual: mostPlayed(games),
    effects: (['rapid', 'blitz'] as const).flatMap((s) => trainingEffects(games, analyses, kinds, s)).map((e) => ({ name: trainedName(e.trained.id), verdict: e.verdict })),
    recent: focusGames(games, analyses),
    waiting: spotsWaiting(games, analyses),
  };
}

const pct = (v: number) => `${Math.round(v)}%`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "a, b and c" */
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);

const known = (f: Facts) => f.lost.lost.length >= LOSS_MIN;
const main = (f: Facts): Road => f.roads.find((r) => r.speed === f.usual)!;
const soon = (r: Road) => likelyAt(r, addMonths(r.now, AHEAD_MONTHS));

// ---------- the one thing to work on ----------

const A_BIT = `So train a little every day: today's ${DAY_MS / 60_000} minutes on the Train page work on a bit of everything.`;
/** Where he trains it: Safe or not? begins with the unsafe moves that cost him most, My mistakes with the chances he missed. */
const trainAt = (spot: SpotId): string => (spot.startsWith('chance.')
  ? 'On the Train page, My mistakes brings back the chances you missed in your own games.'
  : 'On the Train page, Safe or not? trains exactly this.');

interface OneThing { says: string[]; habit: string }
/** His clock when most of his losses are on the clock, else the mistake that costs him most; null when nothing stands out. */
function oneThing(f: Facts): OneThing | null {
  if (known(f) && f.lost.groups[0].how === 'time') {
    return {
      says: [`Your clock. ${lossHeadline(f.lost)}`, MISSION_HABIT.clock, 'On the Train page, Puzzle rush trains finding moves fast.'],
      habit: MISSION_HABIT.clock,
    };
  }
  const c = f.parts.costs[0];
  if (!c) return null;
  const did = whatItDid(c, f.recent);
  const habit = habitFor(c.leak.spot);
  return {
    says: [`The mistake that costs you most is ${lower(c.leak.info.name)}.`, `${c.decided ? did : `It came up ${did}`}.`, habit, trainAt(c.leak.spot)],
    habit,
  };
}

// ---------- the six answers ----------

function lose(f: Facts): string[] {
  const r = f.lost;
  if (!known(f)) return [r.lost.length ? lossHeadline(r) : `No lost games in the last ${AHEAD_MONTHS} months.`, `Ask me again when there are ${LOSS_MIN}.`];
  const others = r.groups.slice(1).filter((g) => g.games.length).map((g) => `${lower(LOSS_NAME[g.how])} (${pct(g.share)})`);
  const kind = r.kinds[0], when = [...r.phases].sort((a, b) => b.share - a.share)[0];
  const means = kind && KIND_HELP[kind.kind].replace(/^[^:]*: /, '').replace(/\.$/, '');
  return [
    lossHeadline(r),
    ...(others.length ? [`The other reasons: ${and(others)}.`] : []),
    ...(kind ? [`When one move decided a game, this came up most: ${means} (${pct(kind.share)}).`] : []),
    ...(when?.n ? [`That move was played in the ${when.phase === 'middlegame' ? 'middle game' : when.phase} ${pct(when.share)} of the time.`] : []),
  ];
}

function work(f: Facts): string[] {
  const one = oneThing(f);
  if (one) return one.says;
  return [f.waiting ? 'I am still counting your games, so ask me again in a few minutes.' : 'No mistake with a pattern stands out yet.', A_BIT];
}

/** The month the page compares, and the real changes in it. */
function changesOf(f: Facts): { month: string | null; better: PartChange[]; worse: PartChange[] } {
  const s = f.parts.months[f.usual] ?? f.parts.months.rapid ?? f.parts.months.blitz;
  const of = (v: string) => f.parts.changes.filter((c) => c.item.verdict === v);
  return { month: s ? monthWord(s.month) : null, better: of('better'), worse: of('worse') };
}
const SAME = (month: string) => `In ${month} nothing changed more than luck can change it.`;

function better(f: Facts): string[] {
  const { month, better: up, worse: down } = changesOf(f);
  const what = (l: PartChange[]) => `${things(l.length)} got ${l === up ? 'better' : 'worse'} in ${month}${l.length === 1 ? ':' : ', for example'} ${changeWords(l[0])}.`;
  const first = !month ? `Too early to say. I compare whole months, and one of them needs ${SUMMARY_MIN_GAMES} analysed games.`
    : up.length && down.length ? `In part. Better in ${month}: ${changeWords(up[0])}. Worse: ${changeWords(down[0])}.`
      : up.length ? `Yes. ${what(up)}`
        : down.length ? `Not clearly, and ${lower(what(down))}`
          : `Not clearly. ${SAME(month)}`;
  return [first, paceSaid(main(f)), ...(f.effects.length ? [`Is your training working? ${workingLine(f.effects)}`] : [])];
}

/** His pace, and what "give or take" says about it. */
function paceSaid(r: Road): string {
  const { fc, speed } = r, pace = paceWords(fc);
  if (!fc.enough) return noForecast(r)!;
  if (!/^about/.test(pace)) return `Your ${speed} rating stays about the same${pace.slice(pace.indexOf(','))} a month.`;
  const sure = Math.abs(fc.perMonth) > fc.give;
  return `Your ${speed} pace is ${pace}, so ${sure ? `you are really ${fc.perMonth > 0 ? 'climbing' : 'dropping'}` : 'you may also be standing still'}.`;
}

const forecastLine = (r: Road): string => {
  const { about, low, high } = soon(r);
  return `At this pace your ${r.speed} rating is about ${about} in ${AHEAD_MONTHS} months, likely between ${low} and ${high}.`;
};

/** One goal in one line, with the word of its badge on the page. */
function goalLine(r: Road): string {
  const { goal, fc, now, speed } = r;
  const g = goal!, name = upper(speed);
  if (fc.verdict === 'there') return `${name}: you have reached your goal of ${g.rating}.`;
  if (g.date <= now) return `${name}: the date of your goal is over. You can set a new one on Progress.`;
  if (!fc.enough) return `${name}: too early to say. ${noForecast(r)}`;
  const by = new Date(g.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const word = fc.verdict === 'fast_enough' ? 'you are on the way' : fc.verdict === 'too_slow' ? 'you are behind' : 'too early to say';
  const pace = paceWords(fc);
  return `${name}: ${word}. ${g.rating} by ${by} needs ${needWords(fc.neededPerMonth)}, and your pace is ${/^about/.test(pace) ? pace : `about 0${pace.slice(pace.indexOf(','))}`}.`;
}

function goal(f: Facts): string[] {
  const aims = f.roads.filter((r) => r.goal), r = main(f);
  if (!aims.length) return [r.fc.enough ? forecastLine(r) : noForecast(r)!, 'You have no goal yet. You can set one on Progress.'];
  // the forecast of the mode he plays most, or of the first goal that has one
  const ahead = [...(r.goal ? [r] : []), ...aims].find((x) => x.fc.enough);
  const lines = [...aims.map(goalLine), ...(ahead ? [forecastLine(ahead)] : [])];
  return lines.length > 1 ? lines : [...lines, 'Play on, then I can tell you more.'];
}

function good(f: Facts): string[] {
  const { well, compared } = f.parts;
  if (!compared) return ['I am still comparing you with the players you face.', 'Ask me again in a few minutes.'];
  const up = changesOf(f).better.slice(0, Math.max(0, 3 - well.length)).map(changeLine);
  if (!well.length) {
    if (up.length) return [...up, 'Against the players you face nothing stands out yet.'];
    const { rest } = f.parts;
    return [nothingWell(rest), mostlyUnknown(rest) ? 'Ask me again when the engine has analysed more of them.' : 'That is normal: chess.com gives you players of your own strength.'];
  }
  return [`${things(well.length)} you do better than the players you face.`, ...well.map((p) => numberLine(p.main)), ...up];
}

/** Where his rating goes, and what that means for his goal. */
function ratingLine(r: Road): string | null {
  const { fc, current, speed, now } = r;
  if (current === null) return null;
  if (fc.verdict === 'there') return `Your ${speed} rating is ${current}: you have reached your goal.`;
  if (!fc.enough) return null;
  const { about } = soon(r);
  const goes = perMonthWords(fc.perMonth) === perMonthWords(0) ? `is still about ${about}` : `goes from ${current} to about ${about}`;
  const meant = !r.goal || r.goal.date <= now ? ''
    : fc.verdict === 'fast_enough' ? ' That is fast enough for your goal.'
      : fc.verdict === 'too_slow' ? ` Your goal needs more: ${needWords(fc.neededPerMonth)}.`
        : ' Whether that is enough for your goal, it is too early to say.';
  return `At this pace your ${speed} rating ${goes} in ${AHEAD_MONTHS} months.${meant}`;
}

/** "Explain my evaluation": why he loses, the rest of the page in the order it matters, and one thing to do. */
function all(f: Facts): string[] {
  const rating = ratingLine(main(f)) ?? noForecast(main(f))!;
  if (!f.parts.games) return [rating, 'To tell you why you lose, the engine has to analyse your games first.'];
  const { well, rest, costs } = f.parts;
  const c = costs[0], behind = rest.find((p) => p.state === 'work');
  const { month, better: up, worse: down } = changesOf(f);
  const changed = [...down.slice(0, 1), ...up.slice(0, 1)];
  const one = oneThing(f);
  return [
    f.lost.lost.length ? lossHeadline(f.lost) : lose(f)[0],
    ...(c ? [`What costs you most is ${lower(c.leak.info.name)}: ${c.decided ? lower(whatItDid(c, f.recent)) : `it came up ${whatItDid(c, f.recent)}`}.`] : []),
    ...(well.length ? [`You are better than the players you face ${and(well.map((p) => p.phrase))}.`] : []),
    ...(behind ? [`${behind.name} needs work. ${numberLine(behind.main)}`] : []),
    ...(changed.length ? [changed.map(changeLine).join(' ')] : month ? [SAME(month)] : []),
    ...(main(f).current === null ? [] : [rating]),
    one ? `So do one thing in every game. ${one.habit}` : A_BIT,
  ];
}

export function answersFrom(f: Facts): ReadyAnswer[] {
  const goals = f.roads.some((r) => r.goal);
  const out: ReadyAnswer[] = [
    { id: 'all', ask: 'Explain my evaluation', says: all(f) },
    { id: 'lose', ask: 'Why do I lose?', says: lose(f) },
    { id: 'work', ask: 'What should I work on?', says: work(f) },
    { id: 'better', ask: 'Am I getting better?', says: better(f) },
    { id: 'goal', ask: goals ? 'Will I reach my goal?' : 'Where is my rating going?', says: goal(f) },
    { id: 'good', ask: 'What am I good at?', says: good(f) },
  ];
  // before the engine has looked at a game, only his ratings say something
  return f.parts.games ? out : out.filter((a) => a.id === 'all' || a.id === 'goal');
}

/**
 * Every question he can ask and its answer; none without a game. Quick when the parts of his game are counted already. Else it
 * counts them in one piece, which holds the browser for a moment: ui/evaluation/useReadyAnswers.ts counts them in steps first.
 */
export function readyAnswers(d: ProgressData): ReadyAnswer[] {
  return d.games.length ? answersFrom(factsOf(d)) : [];
}
