// The player file: what the coach knows about the player before a talk begins, read fresh from their saved data. It is a list of
// parts, the most important first. Each part says what a page of the app says, made by the page's own functions and in its own
// words (the folder file/), so the coach and the pages never disagree. Settings shows this exact text ("About you").
import type { DrillCheck, Mission } from '../../src/contracts/types';
import type { CoachNote } from '../../src/coach/protocol';
import { WIN_CHECKS, type WinCheck } from '../../src/trainer/winit';
import { COL, drills, readAll } from './data';
import { gamesPart, notesPart, talksPart, type BeforeSaved } from './file/before';
import { coursePart } from './file/course';
import { fitted, type FilePart } from './file/parts';
import { gamePart, lossPart, missionPart, numbersPart, openingPart, playerPart, weekPart, type ProgressSaved } from './file/progress';
import { dayPart, trainingPart, type TrainingSaved } from './file/training';
import { MAX_ACTIVE_NOTES } from './notes';
import { savedCourse, savedDays, savedGames, savedTalks, savedTraining } from './playerData';

/** The file is read again with every message of a talk: no longer than this many letters. */
export const FILE_MOST = 14_000;

export interface PlayerData extends ProgressSaved, TrainingSaved, BeforeSaved {}

/** The newest that the coach wrote down and that still count. */
export async function activeNotes(): Promise<CoachNote[]> {
  const notes = await readAll<CoachNote>(COL.notes);
  return notes.filter((n) => n.status === 'active').sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_ACTIVE_NOTES);
}

/** Everything that is saved about them. `openTalkId`: the talk that is just beginning, or going on. */
export async function savedPlayer(openTalkId?: string): Promise<PlayerData> {
  const [games, training, days, talks, progress, missions, all, drillChecks, winChecks, notes] = await Promise.all([
    savedGames(), savedTraining(), savedDays(), savedTalks(), savedCourse(), readAll<Mission>('missions'),
    drills(), readAll<DrillCheck>('drill_checks'), readAll<WinCheck>(WIN_CHECKS), activeNotes(),
  ]);
  return { ...games, ...training, ...days, ...talks, progress, missions, drills: all, drillChecks, winChecks, notes, openTalkId };
}

/** When the file gets too long, the last ones are left out: a tool has those numbers too. */
const PARTS: ((d: PlayerData) => FilePart)[] = [
  playerPart, lossPart, missionPart, gamePart, dayPart, trainingPart, gamesPart, talksPart, notesPart, weekPart, coursePart, openingPart, numbersPart,
];

export const playerFileFrom = (d: PlayerData): string => fitted(PARTS.map((part) => part(d)), FILE_MOST);

/** The player file as the coach gets it when a talk begins. */
export const playerFileText = async (openTalkId?: string): Promise<string> => playerFileFrom(await savedPlayer(openTalkId));
