// The coach's notes: a habit he saw, always tied to a move of a saved game. The newest twenty are in the player file.
import { notationToWords, type CoachNote } from '../../src/coach/protocol';
import { COL, gamesAndAnalyses, readAll, save } from './data';
import { Refusal, act, intArg, strArg, type Input, type ToolCtx } from './toolKit';

export const MAX_ACTIVE_NOTES = 20;

/** Saves a note after checking it points to a real game and move. Older active notes beyond 20 are archived. */
export async function saveNote(n: { gameId: string; ply: number; topic: string; text: string; sessionId?: string }): Promise<CoachNote> {
  const { games } = await gamesAndAnalyses();
  const g = games.find((x) => x.id === n.gameId);
  if (!g) throw new Refusal(`There is no saved game with id ${n.gameId}.`, 'note_refused');
  if (!Number.isInteger(n.ply) || n.ply < 1 || n.ply > g.plyCount) throw new Refusal(`That game has no move ${n.ply}.`, 'note_refused');
  const note: CoachNote = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    gameId: n.gameId, ply: n.ply, topic: n.topic.slice(0, 40), text: n.text.slice(0, 300),
    createdAt: Date.now(), status: 'active', sessionId: n.sessionId,
  };
  await save(COL.notes, note);
  const active = (await readAll<CoachNote>(COL.notes)).filter((x) => x.status === 'active').sort((a, b) => b.createdAt - a.createdAt);
  for (const old of active.slice(MAX_ACTIVE_NOTES)) await save(COL.notes, { ...old, status: 'archived' });
  return note;
}

export async function addNote(ctx: ToolCtx, input: Input) {
  const note = await saveNote({
    gameId: strArg(input, 'game_id', 80)!,
    ply: intArg(input, 'ply', 1, 1000),
    topic: notationToWords(strArg(input, 'topic', 40)!),
    text: notationToWords(strArg(input, 'text', 300)!),
    sessionId: ctx.s.id,
  });
  act(ctx, { type: 'note_added', note });
  return { accepted: true, note_id: note.id };
}
