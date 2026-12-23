// The end of a session in words and numbers: how much was right, his level before and after, what comes back and when, and
// the one thing to do next. Pure, so it is tested without a browser (SummaryView.tsx shows it).
import { VISION_LEVELS, focusName, type VisionLevel } from '../../eval';
import { RUSH_MODE_NAME, reachedRating } from '../../rush/run';
import type { FocusKey, RushMode, RushRun } from '../../rush/types';
import type { Level, Part, Summary, Trainer, TrainerItem, TrainerMode } from '../../trainer/types';
import { levelWords, ratingText } from './pageWords';
import type { Taken } from './play';
import type { Sitting } from './sitting';

/** What he chose: a kind of practice, what it aims at, and the clock of a rush. */
export interface Choice { mode: TrainerMode; aims: FocusKey[]; clock: RushMode }

/** A session that is over. */
export interface Finished {
  choice: Choice;
  done: Taken[];
  ended: Sitting['ended'];
  summary: Summary;
  /** A rush: the run, and the best one before it on this clock. */
  rush?: { run: RushRun; best: number };
}

/** Which of the four kinds of the Train page a question is: a position of his own is one of his mistakes. */
export const partOf = (it: TrainerItem): Part => (it.kind !== 'puzzle' ? it.kind : it.puzzle.source === 'own' ? 'mistakes' : 'puzzles');

/** His time on an item: "8 s", "1 min 12 s". */
export function timeWords(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
}

/** "today", "tomorrow", "in 3 days": by his calendar, not by 24 hours. */
export function dayWords(at: number, now: number): string {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** When what he missed comes back: beside the number of it. */
export function backWords(n: number, nextAt: number | undefined, now: number): string {
  if (!n || nextAt === undefined) return '';
  return `${n > 1 ? 'the first ' : ''}${dayWords(nextAt, now)}`;
}

/** His level after a session, and what it was before; until it stands on enough answers, how many are still missing. */
export function levelChange(before: Level, after: Level): { value: string; hint: string } {
  const [was, is] = [levelWords(before), levelWords(after)];
  if (is.missing) return { value: '–', hint: `${is.missing} more answer${is.missing === 1 ? '' : 's'} and it shows here` };
  return { value: is.rating, hint: was.missing ? is.give : `${was.rating === is.rating ? 'as before' : `it was ${was.rating}`}, ${is.give}` };
}

/** Beside an item in the list: what the green or red sign alone does not say. */
export function noteOf(t: Taken): string {
  if (t.result.hint) return 'with a hint';
  if (t.play.kind === 'puzzle' && t.play.end === 'shown') return 'you asked for the answer';
  return t.result.ok && t.result.sawWhy === false ? 'their answer not found' : '';
}

export interface StatWords { label: string; value: string; hint?: string }

const best = (score: number, before: number): string =>
  (before <= 0 ? '' : score > before ? `a new best, it was ${before}` : score === before ? 'as good as your best' : `your best is ${before}`);

/** The numbers at the end, only those that say something about this session. `vision`: his board vision level by now. */
export function statsOf(f: Finished, now: number, vision?: Pick<VisionLevel, 'level' | 'name'>): StatWords[] {
  const { summary: s, done, rush } = f;
  const stat = (label: string, value: string, hint = ''): StatWords => ({ label, value, ...(hint ? { hint } : {}) });
  const out: StatWords[] = [rush ? stat('Solved', String(rush.run.score), best(rush.run.score, rush.best)) : stat('Right', `${s.right} of ${s.total}`)];
  const got = rush && reachedRating(rush.run);
  if (got) out.push(stat('You got to', ratingText(got), 'how hard the puzzles were'));
  if (f.choice.mode === 'safe') {
    const lost = done.filter((d) => d.item.kind === 'safe' && !d.item.round.safe);
    if (lost.length) out.push(stat('Danger seen', `${lost.filter((d) => d.result.said === false).length} of ${lost.length}`, 'moves that were not safe'));
  }
  if (f.choice.mode === 'look') {
    const looks = done.flatMap((d) => (d.play.kind === 'look' ? d.play.round.results : []));
    const count = (of: 'answer' | 'found' | 'wrong') => looks.reduce((t, r) => t + r[of].length, 0);
    if (count('answer')) out.push(stat('Pieces found', `${count('found')} of ${count('answer')}`, count('wrong') ? `${count('wrong')} tapped by mistake` : ''));
    if (vision) out.push(stat('Board vision level', `${vision.level} of ${VISION_LEVELS.length}`, vision.name));
  }
  // only a puzzle of the collection has a known difficulty, so only those can move his level
  if (done.some((d) => d.item.kind === 'puzzle' && d.item.puzzle.source === 'lichess')) {
    const { value, hint } = levelChange(s.before, s.after);
    out.push(stat('Your level', value, hint));
  }
  if (s.back > 0) out.push(stat(s.back === 1 ? 'Comes back' : 'Come back', String(s.back), backWords(s.back, s.nextAt, now)));
  return out;
}

/** The line under the title: how a rush went to its end, or what the ten items aimed at. */
export function howItWent(f: Finished): string {
  if (f.choice.mode === 'aim') return f.choice.aims.map(focusName).join(' · ');
  if (!f.rush) return '';
  const after = ` after ${timeWords(f.rush.run.ms)}`;
  const how = f.ended === 'strikes' ? `Three wrong answers${after}` : f.ended === 'time' ? 'The time is over' : f.ended === 'stopped' ? `You stopped it${after}` : 'No puzzles left';
  return `${RUSH_MODE_NAME[f.choice.clock]}. ${how}.`;
}

/** The gold button at the end of a training he picked himself: more of the same while there is something; null: the way back is the next thing. */
export function againWords(mode: Exclude<TrainerMode, 'today'>, r: Trainer['ready']): string | null {
  const more = (n: number) => (n <= 0 ? null : n >= 10 ? 'Ten more' : `${n} more`);
  if (mode === 'rush') return 'Go again';
  if (mode === 'aim') return 'Ten more';
  if (mode === 'look') return r.look ? 'Six more moves' : null;
  return more(r[mode]);
}
