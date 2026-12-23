// Which of his games the coach goes through with him next: a lost game, or a draw he had been winning, from the last two
// weeks, the newest first, with at least one moment to talk about and no finished lesson yet.
import type { GameAnalysis, GameRecord } from '../../contracts/types';
import { countsForEvaluation } from '../../eval/matrix';
import { lossStory } from '../../eval/lossWords';
import { whyLost } from '../../eval/losses';
import { lessonMoments, storyOf } from './moments';
import type { LessonRecord } from './store';
import { foundOver, thinkingOver, type ThinkingHabit } from './habits';
import { THINKING_WORDS, type GameStory } from './talk';

export const LESSON_DAYS = 14;
/** From this many lessons on, what came up most says something about him. */
export const ENOUGH_LESSONS = 3;
const DAY = 86_400_000;

export interface NextLesson {
  game: GameRecord;
  story: GameStory;
  moments: number;
  /** He has not lost a game since (or drawn one he was winning). */
  last: boolean;
}

/** Games of his own, on chess.com or added by hand: after a game here the coach was beside him already. */
const his = (g: GameRecord): boolean => countsForEvaluation(g) && g.source !== 'app';
const gotAway = (g: GameRecord, a: GameAnalysis): boolean => g.result === 'loss' || (g.result === 'draw' && storyOf(g, a) === 'draw_slip');

export function nextLesson(
  games: readonly GameRecord[], analyses: Record<string, GameAnalysis>, lessons: readonly LessonRecord[], now: number,
): NextLesson | null {
  const done = new Set(lessons.filter((l) => l.done).map((l) => l.gameId));
  const since = now - LESSON_DAYS * DAY;
  let last = true;
  for (const game of [...games].sort((a, b) => b.playedAt - a.playedAt)) {
    if (game.playedAt < since) return null;
    const a = analyses[game.id];
    if (!a || !his(game) || !gotAway(game, a)) continue;
    const moments = done.has(game.id) ? 0 : lessonMoments(game, a).length;
    if (moments) return { game, story: storyOf(game, a), moments, last };
    last = false;
  }
  return null;
}

export function lessonTitle(n: Pick<NextLesson, 'story' | 'last'>): string {
  if (n.story === 'draw_slip') return `Learn from ${n.last ? 'the' : 'a'} win that got away`;
  return n.last ? 'Learn from your last loss' : 'Learn from a game you lost';
}

/** How a game went, in the words the rest of the app uses for it. */
export function howItWent(game: Pick<GameRecord, 'result' | 'termination'>, a: GameAnalysis | undefined): string {
  if (!a) return game.result === 'win' ? 'You won' : game.result === 'draw' ? 'A draw' : 'You lost';
  if (game.result === 'win') return 'You won';
  if (game.result === 'draw') return storyOf(game, a) === 'draw_slip' ? 'You were winning and got a draw' : 'A draw';
  const why = whyLost(game, a);
  if (!why) return 'You lost';
  return why.how === 'time' ? 'Your time ran out' : lossStory(why).head;
}

/** "you said it was safe, and it wasn't (4 of 9 times)". */
export function habitWords(h: ThinkingHabit): string {
  const { said } = THINKING_WORDS[h.kind];
  return `${said.charAt(0).toLowerCase()}${said.slice(1)} (${h.n} of ${h.of} times)`;
}

export interface LessonsSoFar {
  found: number;
  asked: number;
  /** What came up most in how he was thinking, once there are enough lessons to say it. */
  habit: ThinkingHabit | null;
  /** "Test me": the made-up positions he judged right. */
  tests: { right: number; of: number };
}
/** All his lessons together. Null until he has been asked three things: before that it says nothing about him. */
export function lessonsSoFar(records: readonly LessonRecord[]): LessonsSoFar | null {
  const { found, asked } = foundOver(records);
  if (asked < 3) return null;
  const top = records.length >= ENOUGH_LESSONS ? thinkingOver(records)[0] : undefined;
  const tests = records.flatMap((r) => r.runs).reduce((s, x) => ({ right: s.right + (x.tests?.right ?? 0), of: s.of + (x.tests?.of ?? 0) }), { right: 0, of: 0 });
  return { found, asked, habit: top && top.n >= 3 ? top : null, tests };
}
