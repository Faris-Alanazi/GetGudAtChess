// What was before this talk, for the player file: the newest games, the lessons and talks so far as the Coach page lists them, and
// the coach's own notes. One line each; get_history and the game tools have the rest. Every line names the id to look further with.
import type { GameRecord } from '../../../src/contracts/types';
import { habitWords, howItWent, lessonsSoFar } from '../../../src/coach/brain/next';
import type { LessonRecord } from '../../../src/coach/brain/store';
import type { CoachMode, CoachNote } from '../../../src/coach/protocol';
import { gameRow, type Saved } from '../findGames';
import type { CoachSessionRecord } from '../session';
import { MODE_NAME, dayText, shortened, type FilePart } from './parts';

export interface BeforeSaved extends Saved {
  lessons: LessonRecord[];
  talks: CoachSessionRecord[];
  notes: CoachNote[];
  /** The talk that is going on now: it is not one of the past. */
  openTalkId?: string;
}

const NEWEST = 5;
/** Two short sentences of a summary; the lookup has all of it. */
const SUMMARY = 220;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** "rapid", "blitz": in the middle of a sentence. */
export const speedOf = (g: GameRecord): string => lower(MODE_NAME[g.speed]);

// ---------- the newest games ----------

function gameLine(g: GameRecord, d: BeforeSaved): string {
  const r = gameRow(g, d);
  const move = r.the_move;
  const why = r.why_he_lost && ` ${r.why_he_lost}${move ? ` at move ${move.move_number}${move.kind_of_mistake ? `: ${move.kind_of_mistake}` : ''}` : ''}.`;
  return [
    `- ${dayText(g.playedAt)}, ${speedOf(g)} with ${g.playerColor === 'white' ? 'White' : 'Black'} against ${r.opponent}${r.where ? ` (in this app: ${r.where})` : ''}: ${r.result}.`,
    r.analysed ? why ?? '' : ' Not analysed yet.', /^unknown$/i.test(r.opening) ? '' : ` ${r.opening}.`, ` (game_id ${g.id})`,
  ].join('');
}

export function gamesPart(d: BeforeSaved): FilePart {
  const newest = [...d.games].sort((a, b) => b.playedAt - a.playedAt).slice(0, NEWEST);
  return { title: 'Their newest games', lines: newest.map((g) => gameLine(g, d)) };
}

// ---------- lessons and talks ----------

export interface PastLesson { record: LessonRecord; game: GameRecord }

/** The lessons with something in them whose game is still there, the newest first. */
export function pastLessons({ lessons, games }: Pick<BeforeSaved, 'lessons' | 'games'>): PastLesson[] {
  const byId = new Map(games.map((g) => [g.id, g]));
  return lessons.flatMap((record) => { const game = byId.get(record.gameId); return game && record.runs.length ? [{ record, game }] : []; })
    .sort((a, b) => b.record.at - a.record.at);
}

/** The talks he had, the newest first. One inside a lesson belongs to the lesson, as on the page. */
export const pastTalks = ({ talks, openTalkId }: Pick<BeforeSaved, 'talks' | 'openTalkId'>): CoachSessionRecord[] =>
  talks.filter((t) => t.id !== openTalkId && t.mode !== 'lesson' && t.transcript.length > 0).sort((a, b) => b.updatedAt - a.updatedAt);

export function lessonWords({ record, game }: PastLesson, analyses: Saved['analyses']): string {
  const asked = record.runs.filter((x) => x.found);
  const found = asked.filter((x) => x.found !== 'shown').length;
  const state = !record.done ? ' Not finished.' : asked.length ? ` ${found} of ${asked.length} found.` : '';
  return `a lesson: ${speedOf(game)} against ${game.opponentName}, played on ${dayText(game.playedAt)} (game_id ${game.id}). ${howItWent(game, analyses[game.id])}.${state}`;
}

const TALK: Record<CoachMode, string> = {
  talk: 'a talk', review: 'a talk about a game', play: 'a talk during a game', position: 'a talk about a position', lesson: 'a talk in a lesson',
};
export const talkKind = (t: CoachSessionRecord): string => TALK[t.mode ?? 'review'];

function talkWords(t: CoachSessionRecord): string {
  const said = (role: 'owner' | 'coach') => t.transcript.find((l) => l.role === role)?.text;
  const his = said('owner'), yours = said('coach');
  const about = t.summary ? ` ${shortened(t.summary, SUMMARY)}` : his ? ` They began with: "${shortened(his, SUMMARY)}"` : yours ? ` You began with: "${shortened(yours, SUMMARY)}" They did not answer.` : '';
  return `${talkKind(t)} (talk_id ${t.id}${t.gameId ? `, game_id ${t.gameId}` : ''}).${about}`;
}

/** What the page says over all lessons together; null while there are too few to say anything. */
export function soFarWords(lessons: LessonRecord[]): string | null {
  const sum = lessonsSoFar(lessons);
  return sum && `In your lessons you found the answer yourself ${sum.found} of ${sum.asked} times.${sum.habit ? ` What came up most: ${habitWords(sum.habit)}.` : ''}`;
}

export function talksPart(d: BeforeSaved): FilePart {
  const rows = [
    ...pastLessons(d).map((l) => ({ at: l.record.at, words: lessonWords(l, d.analyses) })),
    ...pastTalks(d).map((t) => ({ at: t.updatedAt, words: talkWords(t) })),
  ].sort((a, b) => b.at - a.at).slice(0, NEWEST);
  const sum = soFarWords(d.lessons);
  return { title: 'Lessons and talks so far', lines: [...(sum ? [`Their Coach page says: "${sum}"`] : []), ...rows.map((r) => `- ${dayText(r.at)}, ${r.words}`)] };
}

// ---------- the coach's own notes ----------

export const notesPart = ({ notes }: Pick<BeforeSaved, 'notes'>): FilePart => ({
  title: 'Your notes from earlier talks',
  lines: notes.map((n) => `- ${dayText(n.createdAt)}, ${n.topic}: ${n.text} (game_id ${n.gameId}, ply ${n.ply})`),
});
