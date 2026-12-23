// The Train page in the player file: today's 30 minutes as its card shows them, and how each training goes. Every number comes
// from the function its page uses (src/trainer, src/rush, src/eval), and what has no data yet is left out.
import type { Drill, DrillCheck, VisionAttempt } from '../../../src/contracts/types';
import { nextLesson, lessonTitle } from '../../../src/coach/brain/next';
import type { LessonRecord } from '../../../src/coach/brain/store';
import { checkedDrills } from '../../../src/core/drills';
import { OPENINGS } from '../../../src/course/lines';
import { shelf } from '../../../src/course/shelf';
import { stepNow } from '../../../src/course/today';
import type { CourseProgress } from '../../../src/course/types';
import { workingLine } from '../../../src/eval/partWords';
import { trainedKinds, trainedName, trainingEffects } from '../../../src/eval/training';
import { LOOK_NAMES, LOOK_ORDER, VISION_LEVELS, visionLevel } from '../../../src/eval/vision';
import { RUSH_MODE_NAME, bestFor, reachedRating } from '../../../src/rush/run';
import type { RushMode, RushRun } from '../../../src/rush/types';
import { dayNow, emptyDay, lastSeven, planDay, trainDay, type TrainDay } from '../../../src/trainer/day';
import { levelOf, ratedAnswers } from '../../../src/trainer/level';
import { isDue } from '../../../src/trainer/memory';
import type { TrainerAnswer } from '../../../src/trainer/types';
import { MATES, bestOf, listOf, nextTask, tasksOf, type WinCheck, type WinResult } from '../../../src/trainer/winit';
import { levelWords, ratingText } from '../../../src/ui/puzzles/pageWords';
import { DAY_TITLE, PART_NAME, barOf, countWords, minutesWords } from '../../../src/ui/train/day/words';
import { nameOf } from '../../../src/ui/winit/words';
import type { Saved } from '../findGames';
import { MODE_NAME, dayText, some, type FilePart } from './parts';

export interface TrainingSaved extends Saved {
  /** One record for each day of training, and the rounds that were finished before a day was 30 minutes. */
  days: TrainDay[];
  doses: { at: number }[];
  answers: TrainerAnswer[];
  runs: RushRun[];
  looks: VisionAttempt[];
  drills: Drill[];
  drillChecks: DrillCheck[];
  wins: WinResult[];
  winChecks: WinCheck[];
  lessons: LessonRecord[];
  /** How far they are in the lines of the openings course. */
  progress: Record<string, CourseProgress | undefined>;
}

/** The names on the Train page (ui/puzzles/words.ts has them too, with half of the pages behind it). */
export const TRAINING_NAME = { puzzles: 'Puzzles', mistakes: 'My mistakes', safe: 'Safe or not?', look: 'Board vision', rush: PART_NAME.rush, win: PART_NAME.win } as const;

const MONTH = 30 * 86_400_000;
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);

// ---------- today's 30 minutes ----------

const noon = (day: string) => new Date(`${day}T12:00:00`).getTime();
const weekday = (day: string) => new Date(noon(day)).toLocaleDateString('en-US', { weekday: 'long' });

/** Which of the last seven days were done. Nothing before the first one that was ever counted. */
function weekLine(week: { day: string; done: boolean }[], days: Record<string, TrainDay>, old: ReadonlySet<string>): string | null {
  const first = [...Object.keys(days), ...old].sort()[0];
  if (first === undefined) return null;
  const done = week.filter((d) => d.done).map((d) => weekday(d.day));
  // today stands in the line above
  const begun = week.slice(0, -1).filter((d) => !d.done && days[d.day]?.ms).map((d) => `${weekday(d.day)}, ${countWords(days[d.day].ms)}`);
  const from = noon(week[0].day), to = noon(week.at(-1)!.day);
  const same = new Date(from).getMonth() === new Date(to).getMonth();
  return [
    `Of the last 7 days (${same ? new Date(from).getDate() : dayText(from)} to ${dayText(to)}), ${done.length ? `${done.length} ${done.length === 1 ? 'was' : 'were'} done: ${and(done)}` : 'none was done'}.`,
    ...(begun.length ? [`Begun, not done: ${begun.join('; ')}.`] : []),
    ...(first > week[0].day ? [`The app counts them since ${dayText(noon(first))}.`] : []),
  ].join(' ');
}

/** The card on top of the Train page, and the lesson that waits on the Coach page. */
export function dayPart(d: TrainingSaved): FilePart {
  const { now, progress } = d;
  const days = Object.fromEntries(d.days.map((x) => [x.id, x]));
  const old = new Set(d.doses.map((x) => trainDay(x.at)));
  const id = dayNow(days, now);
  const today = days[id] ?? emptyDay(id);
  const lesson = nextLesson(d.games, d.analyses, d.lessons, now);
  const plan = planDay(today, {
    coach: !!lesson, mix: true, rush: true,
    openings: !!stepNow(shelf(OPENINGS, progress).map((opening) => ({ opening, ids: opening.lines.map((l) => l.id) })), progress, now),
    win: !!nextTask(tasksOf(d.games, d.analyses, d.winChecks).tasks, d.wins, now),
  });
  const parts = barOf(plan).map((p) => `${p.name}, ${minutesWords(p.minutes)}: ${p.state}${p.state !== 'done' && p.share > 0 ? ', begun' : ''}.`);
  const week = weekLine(lastSeven(days, old, id).map((x) => (x.day === id ? { ...x, done: plan.full } : x)), days, old);
  return {
    title: `${DAY_TITLE} (the training day of ${dayText(noon(id))})`,
    lines: [
      `${countWords(today.ms)}.${plan.full ? ' The day is done.' : ''} ${parts.join(' ')}`,
      ...(week ? [week] : []),
      ...(lesson ? [`The lesson that waits for them: "${lessonTitle(lesson)}". ${MODE_NAME[lesson.game.speed]} against ${lesson.game.opponentName}, ${dayText(lesson.game.playedAt)} (game_id ${lesson.game.id}), ${some(lesson.moments, 'moment')} to look at.`] : []),
    ],
  };
}

// ---------- each training ----------

function levelLine({ answers, runs, now }: TrainingSaved): string | null {
  const level = levelOf(ratedAnswers(answers, runs), now);
  if (!level.n) return null;
  const { rating, give, missing } = levelWords(level);
  return missing ? `Puzzle level: ${some(missing, 'more puzzle')} and it can be said.` : `Puzzle level: ${rating}, ${give} (from ${some(level.n, 'puzzle')}).`;
}

const own = (a: TrainerAnswer) => a.itemId.startsWith('own:');
/** The answers of each training: a position of their own is one of their mistakes. Board vision keeps its answers elsewhere. */
export const trainingOf = (answers: TrainerAnswer[]) => ({
  puzzles: answers.filter((a) => a.kind === 'puzzle' && !own(a)), mistakes: answers.filter((a) => a.kind === 'puzzle' && own(a)), safe: answers.filter((a) => a.kind === 'safe'),
});
/** What was right lately. Board vision has a line of its own: a look at a move is more than right or wrong. */
function rightLine({ answers, now }: TrainingSaved): string | null {
  const lately = answers.filter((a) => a.at >= now - MONTH);
  // single answers are kept since a day of his: what he trained before that is not "nothing"
  const first = Math.min(...answers.map((a) => a.at));
  const since = first > now - MONTH ? `since ${dayText(noon(trainDay(first)))}, when the app began to keep every answer` : 'in the last 30 days';
  const said = (name: string, l: TrainerAnswer[]) => (l.length ? [`${name} ${l.filter((a) => a.ok).length} of ${l.length}`] : []);
  const { puzzles, mistakes, safe } = trainingOf(lately);
  const danger = safe.filter((a) => a.safe === false);
  const all = [
    ...said(TRAINING_NAME.puzzles, puzzles), ...said(TRAINING_NAME.mistakes, mistakes),
    ...said(TRAINING_NAME.safe, safe).map((x) => `${x}${danger.length ? `, danger seen ${danger.filter((a) => a.said === false).length} of ${danger.length}` : ''}`),
  ];
  return all.length ? `Right ${since}: ${all.join('; ')}.` : null;
}

/** They would be asked now: never tried, or their day has come and they were not asked in this training day already. */
function mistakesLine({ drills, drillChecks, answers, now }: TrainingSaved): string | null {
  const day = trainDay(now);
  const asked = new Set(answers.filter((a) => own(a) && trainDay(a.at) === day).map((a) => a.itemId));
  const ready = checkedDrills(drills, Object.fromEntries(drillChecks.map((c) => [c.id, c])))
    .filter((x) => x.attempts === 0 || (!asked.has(`own:${x.id}`) && isDue(x.dueAt, now))).length;
  return ready ? `${TRAINING_NAME.mistakes}: ${some(ready, 'position')} from their own games ${ready === 1 ? 'is' : 'are'} ready to practise.` : null;
}

const CLOCKS: RushMode[] = ['clock5', 'clock3', 'noclock'];
const clockWords = (m: RushMode) => (m === 'noclock' ? 'without a clock' : `in ${RUSH_MODE_NAME[m]}`);
function rushLine({ runs }: TrainingSaved): string | null {
  // from before the new rules: another race, and no page shows them
  const counted = runs.filter((r) => r.start !== undefined).sort((a, b) => b.at - a.at);
  const last = counted[0];
  if (!last) return null;
  const best = CLOCKS.filter((m) => counted.some((r) => r.mode === m)).map((m) => `${bestFor(runs, m)} ${clockWords(m)}`);
  return `${TRAINING_NAME.rush}: best ${best.join(', ')}. The last one, ${dayText(last.at)}: ${last.score} solved ${clockWords(last.mode)}, up to puzzles of level ${ratingText(reachedRating(last)!)}.`;
}

function winLine({ games, analyses, wins, winChecks, now }: TrainingSaved): string | null {
  const { tasks } = tasksOf(games, analyses, winChecks);
  const { list, resting } = listOf(tasks, wins, now);
  const last = [...list, ...resting].flatMap((x) => x.state.last ?? []);
  const won = last.filter((r) => r.won).length;
  const mates = MATES.flatMap((m) => { const n = bestOf(`mate:${m}`, wins); return n === null ? [] : [`with ${nameOf(m)}: ${n}`]; });
  if (!tasks.length && !mates.length) return null;
  const away = `${some(tasks.length, 'won game')} of theirs that got away`;
  return [
    ...(tasks.length ? [`${TRAINING_NAME.win}: ${last.length ? `${away}. Played on: ${won} won, ${last.length - won} not won yet.` : `${away} ${tasks.length === 1 ? 'waits' : 'wait'} to be played on.`}`] : [`${TRAINING_NAME.win}:`]),
    ...(mates.length ? [`Fewest moves for a checkmate ${mates.join(', ')}.`] : []),
  ].join(' ');
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
function visionLine({ looks }: TrainingSaved): string | null {
  if (!looks.length) return null;
  const v = visionLevel(looks);
  const right = LOOK_ORDER.flatMap((l) => (v.stats[l].right === null ? [] : [`${LOOK_NAMES[l].short.toLowerCase()} ${Math.round(v.stats[l].right!)}%`]));
  return [
    `${TRAINING_NAME.look}: level ${v.level} of ${VISION_LEVELS.length} (${v.name}).`,
    ...(right.length ? [`Right: ${right.join(', ')}.`] : []),
    ...(v.scan.seconds === null ? [] : [`All three looks take ${v.scan.seconds.toFixed(1)} s a move.`]),
    ...v.needs.map((n) => `For the next level: ${lower(n)}`),
  ].join(' ');
}

function workingLineOf({ games, analyses, runs, answers, looks }: TrainingSaved): string | null {
  const kinds = trainedKinds(runs, answers, looks);
  if (!kinds.length) return null;
  const effects = (['rapid', 'blitz'] as const).flatMap((s) => trainingEffects(games, analyses, kinds, s));
  return `Is their training working? Their page says: "${workingLine(effects.map((e) => ({ name: trainedName(e.trained.id), verdict: e.verdict })))}"`;
}

/** One line for each training that has something to say. */
export function trainingPart(d: TrainingSaved): FilePart {
  const lines = [levelLine, rightLine, mistakesLine, winLine, rushLine, visionLine, workingLineOf].flatMap((f) => f(d) ?? []);
  return { title: 'What they train, and how it goes', lines };
}
