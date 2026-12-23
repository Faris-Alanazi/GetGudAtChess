// What is saved about him, as the coach's facts read it: his games with their analyses, his training, the openings course.
// Read anew every time (the games at most every 15 seconds).
import type { VisionAttempt } from '../../src/contracts/types';
import type { LessonRecord } from '../../src/coach/brain/store';
import type { CourseProgress } from '../../src/course/types';
import type { RushRun } from '../../src/rush/types';
import type { TrainDay } from '../../src/trainer/day';
import type { TrainerAnswer } from '../../src/trainer/types';
import { WIN_RESULTS, type WinResult } from '../../src/trainer/winit';
import { serverBook } from './book';
import { appSettings, gamesAndAnalyses, readAll } from './data';
import type { Trained } from './evaluation';
import type { Saved } from './findGames';
import { listSessions, type CoachSessionRecord } from './session';

export const savedGames = async (): Promise<Saved> => ({ ...(await gamesAndAnalyses()), book: serverBook(), now: Date.now() });

export async function savedTraining(): Promise<Trained> {
  const [settings, runs, answers, looks] = await Promise.all([
    appSettings(), readAll<RushRun>('rush_runs'), readAll<TrainerAnswer>('trainer_answers'), readAll<VisionAttempt>('vision_attempts'),
  ]);
  return { settings, runs, answers, looks };
}

/** The days he trained, the rounds from before a day was 30 minutes, and how his games on "Win it" ended. */
export async function savedDays(): Promise<{ days: TrainDay[]; doses: { at: number }[]; wins: WinResult[] }> {
  const [days, doses, wins] = await Promise.all([readAll<TrainDay>('train_days'), readAll<{ at: number }>('trainer_sessions'), readAll<WinResult>(WIN_RESULTS)]);
  return { days, doses, wins };
}

/** The lessons and the talks he has had with the coach. */
export async function savedTalks(): Promise<{ lessons: LessonRecord[]; talks: CoachSessionRecord[] }> {
  const [lessons, talks] = await Promise.all([readAll<LessonRecord>('coach_lessons'), listSessions()]);
  return { lessons, talks };
}

/** How far he is in every line and trap of the openings course, by its id. */
export const savedCourse = async (): Promise<Record<string, CourseProgress>> =>
  Object.fromEntries((await readAll<CourseProgress>('course_progress')).map((p) => [p.id, p]));
