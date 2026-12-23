// One thing he says in a lesson: where the lesson stands is worked out here, then he is either heard (a question is open, and
// nothing may be given away) or answered (the answer is out). The page's own rules came first: what arrives here is what
// they were not sure about.
import { turnOf } from './bill';
import type { ChatDeps, ChatRequest } from './chat';
import { coachSettings } from './data';
import { LessonError, sceneOf } from './lessonFacts';
import { hearHim } from './lessonHear';
import { tellHim } from './lessonTell';
import { plainLine } from './said';
import { addHis, sessionFor, type CoachSessionRecord, type Emit } from './session';

const MAX_LETTERS = 1500;

export async function runLessonTurn(req: ChatRequest, emit: Emit, { stream, engine, analyses }: ChatDeps): Promise<CoachSessionRecord> {
  const words = plainLine(String(req.message ?? ''), MAX_LETTERS);
  if (!words) throw new LessonError('I didn\'t hear anything. Say it once more.');
  const { scene, bits } = await sceneOf(req, engine, analyses);
  const { chatModel } = await coachSettings();
  const s = await sessionFor(req.sessionId, 'lesson', scene.live ? undefined : scene.m.gameId, chatModel);
  addHis(s, req.said, words, { fen: scene.turn.fen });

  return turnOf(s, emit, () => (scene.open
    ? hearHim({ s, scene, words, emit, stream }) : tellHim({ s, scene, words, emit, stream, bits, engine })));
}
