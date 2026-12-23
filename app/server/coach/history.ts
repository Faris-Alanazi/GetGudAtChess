// "What did we talk about last week?", "how did I train this month?": what was before, for a talk in which the player file is too
// short for it. One lookup with a choice: his training day by day, the lessons, the talks (with their lines), and the lines of the
// openings course he has begun. Everything in the words of the pages.
import type Anthropic from '@anthropic-ai/sdk';
import type { VisionAttempt } from '../../src/contracts/types';
import type { LessonRun } from '../../src/coach/brain/store';
import { howItWent } from '../../src/coach/brain/next';
import { MIND_SAYS, THINKING_WORDS } from '../../src/coach/brain/talk';
import { OPENINGS } from '../../src/course/lines';
import { namesAlong } from '../../src/course/names';
import { shelf } from '../../src/course/shelf';
import { progressLabel } from '../../src/course/trainer';
import { trapId, trapSans } from '../../src/course/trap';
import { playOut } from '../../src/course/walk';
import { isSpotId, spotCoachLabel } from '../../src/eval/spots';
import { RUSH_MODE_NAME } from '../../src/rush/run';
import type { RushRun } from '../../src/rush/types';
import { isFull, trainDay, type TimePart, type TrainDay } from '../../src/trainer/day';
import type { TrainerAnswer } from '../../src/trainer/types';
import type { Mate, WinResult } from '../../src/trainer/winit';
import { PART_NAME, countWords, minutesWords } from '../../src/ui/train/day/words';
import { nameOf } from '../../src/ui/winit/words';
import { pastLessons, pastTalks, soFarWords, speedOf, talkKind, type BeforeSaved } from './file/before';
import { openingLine } from './file/course';
import { dayText, shortened } from './file/parts';
import { TRAINING_NAME, trainingOf } from './file/training';
import { dayOf, stepIn, type Saved } from './findGames';
import type { OpeningData } from './openingFacts';
import type { CoachSessionRecord } from './session';
import { hisSide } from './sides';
import { Refusal, dayArg, learnText, oneOf, strArg, type Input } from './toolKit';

export const HISTORY = ['training', 'lessons', 'talks', 'openings'] as const;

export const GET_HISTORY: Anthropic.Beta.BetaTool = {
  name: 'get_history',
  description: 'What was before, further back and in more detail than the player file has it. training: day by day, how long they trained, what, and how much was right. lessons: every lesson you gave them. talks: every talk with you. openings: every line and trap of the openings course they have begun. With id, one lesson moment by moment, or one talk with the lines that were said. For "what did we talk about last time?", "how did I train this week?", "what did I say in that lesson?", "which lines do I know?". An old talk tells you what was said, not what is true on the board: look at a position again before you build on it.',
  input_schema: {
    type: 'object',
    properties: {
      what: { type: 'string', enum: [...HISTORY] },
      id: { type: 'string', description: 'One of them: the game_id of a lesson, or the talk_id of a talk.' },
      from: { type: 'string', description: 'The first day, written 2026-12-01. Left out: training goes back two weeks, the others to the beginning.' },
      to: { type: 'string', description: 'The last day.' },
    },
    required: ['what'],
    additionalProperties: false,
  },
};

export interface HistoryData extends Saved, OpeningData, Pick<BeforeSaved, 'lessons' | 'talks' | 'openTalkId'> {
  days: TrainDay[];
  /** The rounds he finished before a day of training was 30 minutes. */
  doses: { at: number }[];
  answers: TrainerAnswer[];
  runs: RushRun[];
  looks: VisionAttempt[];
  wins: WinResult[];
}

const DAY = 86_400_000;
const TWO_WEEKS = 14;
/** At most this many days, lessons, talks or lines in one answer; of a talk its last lines, each at most this long. */
const MOST = 20;
const MOST_DAYS = 31;
const LINES = 30;
const LETTERS = 280;

interface Span { from: number; until: number }
const spanOf = (input: Input): Span => {
  const to = dayArg(input, 'to');
  // the last day counts to its end, also on a day the clocks change
  return { from: dayArg(input, 'from') ?? -Infinity, until: to === undefined ? Infinity : new Date(to).setDate(new Date(to).getDate() + 1) };
};
const inside = (at: number, s: Span) => at >= s.from && at < s.until;
const cut = <T,>(all: T[], name: string, most = MOST) => ({ [name]: all.slice(0, most), ...(all.length > most ? { older_ones_left_out: all.length - most } : {}) });

// ---------- training ----------

const PART: Record<TimePart, string> = { ...PART_NAME, notation: 'Notation', single: 'Your own choice' };
const winWords = (r: WinResult): string => {
  const what = r.task.startsWith('mate:') ? `checkmate with ${nameOf(r.task.slice(5) as Mate)}` : r.task.startsWith('stalemate:') ? 'a game that ended in stalemate' : 'a won game that got away';
  return `${what}: ${r.won ? `won in ${r.moves} moves${r.takebacks ? ', with a move taken back' : ''}` : 'not won'}`;
};

/** Counting began one day. An empty day before that does not say that he did nothing. */
function countedSince(d: HistoryData, first: string): string | undefined {
  const kinds: [string, string[]][] = [['single answers', d.answers.map((x) => trainDay(x.at))], ['minutes', d.days.filter((x) => x.ms).map((x) => x.id)]];
  const late = kinds.flatMap(([what, days]) => { const from = days.sort()[0]; return from && from > first ? [`${what} since ${from}`] : []; });
  return late.length ? `The app counts ${late.join(', and ')}. What was trained before that may be missing here.` : undefined;
}

function training(d: HistoryData, input: Input) {
  const asked = spanOf(input);
  const last = trainDay(Math.min(d.now, asked.until - 1));
  const noon = new Date(`${last}T12:00:00`);
  const first = asked.from === -Infinity ? dayOf(new Date(noon).setDate(noon.getDate() - (TWO_WEEKS - 1))) : dayOf(asked.from);
  const isIn = (id: string) => id >= first && id <= last;
  const by = new Map<string, { day?: TrainDay; round?: boolean; answers: TrainerAnswer[]; runs: RushRun[]; looks: number; wins: WinResult[] }>();
  const at = (id: string) => by.get(id) ?? by.set(id, { answers: [], runs: [], looks: 0, wins: [] }).get(id)!;
  for (const x of d.days) if (isIn(x.id) && x.ms) at(x.id).day = x;
  for (const x of d.doses) if (isIn(trainDay(x.at))) at(trainDay(x.at)).round = true;
  for (const x of d.answers) if (isIn(trainDay(x.at))) at(trainDay(x.at)).answers.push(x);
  // a rush from before the new rules was another race: its score says nothing now
  for (const x of d.runs) if (x.start !== undefined && isIn(trainDay(x.at))) at(trainDay(x.at)).runs.push(x);
  for (const x of d.looks) if (x.source === 'drill' && isIn(trainDay(x.at))) at(trainDay(x.at)).looks++;
  for (const x of d.wins) if (isIn(trainDay(x.at))) at(trainDay(x.at)).wins.push(x);

  const days = [...by].sort(([a], [b]) => b.localeCompare(a)).map(([id, x]) => {
    const right = Object.entries(trainingOf(x.answers)).flatMap(([k, l]) => (l.length ? [[TRAINING_NAME[k as keyof typeof TRAINING_NAME], `${l.filter((a) => a.ok).length} of ${l.length}`]] : []));
    return {
      day: id,
      ...(x.day || x.round ? { trained: x.day ? countWords(x.day.ms) : 'the round of the day', ...(x.round || isFull(x.day!) ? { done: true } : {}) } : {}),
      ...(x.day ? {
        parts: Object.fromEntries((Object.entries(x.day.parts) as [TimePart, number][]).filter(([, ms]) => ms >= 30_000).map(([p, ms]) => [PART[p], minutesWords(Math.round(ms / 60_000))])),
      } : {}),
      ...(right.length ? { right: Object.fromEntries(right) } : {}),
      ...(x.runs.length ? { puzzle_rush: x.runs.map((r) => `${r.score} solved ${r.mode === 'noclock' ? 'without a clock' : `in ${RUSH_MODE_NAME[r.mode]}`}`) } : {}),
      ...(x.looks ? { board_vision_answers: x.looks } : {}),
      ...(x.wins.length ? { win_it: x.wins.map(winWords) } : {}),
    };
  });
  const note = days.length ? countedSince(d, first) : 'The app has no training of these days.';
  return { span: `${first} to ${last}`, ...cut(days, 'days', MOST_DAYS), ...(note ? { note } : {}) };
}

// ---------- lessons ----------

const FOUND: Record<NonNullable<LessonRun['found']>, string> = { first: 'at the first try', later: 'after another try', shown: 'the answer was shown to him' };

/** The last lines of a talk, as he read them. A board that was shown comes with its position, so that it can be shown again. */
function linesOf(t: CoachSessionRecord) {
  const lines = t.transcript.slice(-LINES).map((l) => ({
    who: l.role === 'owner' ? 'player' : l.role === 'coach' ? 'you' : 'the app',
    ...(l.position ? { showed: l.text, fen: l.position.fen, his_color: l.position.color } : { said: shortened(l.text, LETTERS) }),
  }));
  return { lines, before: t.transcript.length - lines.length };
}

function lessons(d: HistoryData, input: Input, id: string | undefined) {
  const all = pastLessons(d);
  if (id !== undefined) {
    const one = all.find((l) => l.game.id === id);
    if (!one) throw new Refusal(`There is no lesson about a game with the id "${id}". Leave id out for the list.`, 'bad_tool_input');
    const { record, game } = one;
    const talked = d.talks.filter((t) => t.mode === 'lesson' && t.gameId === id && t.id !== d.openTalkId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const said = talked && linesOf(talked);
    return {
      ...lessonRow(one, d),
      moments: record.runs.map((r) => ({
        move_number: d.analyses[id]?.moves.find((m) => m.ply === r.ply)?.moveNumber, ply: stepIn(game, r.ply),
        ...(r.spot && isSpotId(r.spot) ? { kind: spotCoachLabel(r.spot) } : {}),
        ...(r.words || r.mind ? { he_had_in_mind: r.words ? shortened(r.words, LETTERS) : MIND_SAYS[r.mind!] } : {}),
        ...(r.thinking ? { it_showed: THINKING_WORDS[r.thinking].said } : {}),
        ...(r.found ? { found: FOUND[r.found] } : {}), ...(r.hint ? { with_a_hint: true } : {}),
        ...(r.tests ? { test_me: `${r.tests.right} of ${r.tests.of} right` } : {}),
      })),
      ...(said ? { said_in_it: said.lines, ...(said.before ? { earlier_lines_left_out: said.before } : {}) } : {}),
    };
  }
  const span = spanOf(input), sum = soFarWords(d.lessons);
  return { ...(sum ? { over_all_lessons: sum } : {}), ...cut(all.filter((l) => inside(l.record.at, span)).map((l) => lessonRow(l, d)), 'lessons') };
}

function lessonRow({ record, game }: ReturnType<typeof pastLessons>[number], { analyses }: HistoryData) {
  const asked = record.runs.filter((x) => x.found);
  return {
    game_id: game.id, when: dayOf(record.at), game: `${speedOf(game)} against ${game.opponentName}, played on ${dayText(game.playedAt)}`,
    how_it_went: howItWent(game, analyses[game.id]), finished: record.done,
    ...(asked.length ? { found: `${asked.filter((x) => x.found !== 'shown').length} of ${asked.length}` } : {}),
  };
}

// ---------- talks ----------

function talkRow(t: CoachSessionRecord) {
  const first = (role: 'owner' | 'coach') => shortened(t.transcript.find((l) => l.role === role)?.text ?? '', LETTERS);
  const his = first('owner'), yours = first('coach');
  return {
    talk_id: t.id, when: dayOf(t.updatedAt), kind: talkKind(t), ...(t.gameId ? { game_id: t.gameId } : {}),
    ...(t.summary ? { summary: shortened(t.summary, LETTERS) } : his ? { began_with: his } : yours ? { you_began_with: yours } : {}), lines: t.transcript.length,
  };
}

function talks(d: HistoryData, input: Input, id: string | undefined) {
  const all = pastTalks(d);
  if (id !== undefined) {
    const one = all.find((t) => t.id === id);
    if (!one) throw new Refusal(`There is no talk with the id "${id}". Leave id out for the list.`, 'bad_tool_input');
    const { lines, before } = linesOf(one);
    return { ...talkRow(one), ...(one.summary ? { summary: one.summary } : {}), said: lines, ...(before ? { earlier_lines_left_out: before } : {}) };
  }
  const span = spanOf(input);
  return cut(all.filter((t) => inside(t.updatedAt, span)).map(talkRow), 'talks');
}

// ---------- the openings course ----------

function openings(d: HistoryData, input: Input) {
  const span = spanOf(input), { progress, now, book } = d;
  const nameOfLine = (sans: string[]) => book && namesAlong(book, playOut(sans).map((s) => s.fen)).at(-1);
  const rows = OPENINGS.flatMap((o) => [
    ...o.lines.map((l) => ({ o, id: l.id, moves: l.moves.map((m) => m.san), trap: undefined as string | undefined })),
    ...(o.traps ?? []).map((t) => ({ o, id: trapId(t), moves: trapSans(t), trap: t.title as string | undefined })),
  ]).flatMap((x) => { const p = progress[x.id]; const at = p?.lastAt ?? p?.seenAt; return p && at && inside(at, span) ? [{ ...x, p, at }] : []; })
    .sort((a, b) => b.at - a.at);
  return {
    openings: shelf(OPENINGS, progress).map((o) => openingLine(o, d)),
    ...cut(rows.map(({ o, p, at, moves, trap }) => {
      const name = nameOfLine(moves);
      return { opening: o.title, he_plays: o.side, ...(trap ? { trap } : {}), ...(name ? { name } : {}), when: dayOf(at), state: progressLabel(p, now), runs: p.attempts, slips: p.slips, moves };
    }), 'lines'),
  };
}

/** What was said then may be said again, and "you" stays on the side of a board that was shown. */
export function knowHistory(s: CoachSessionRecord, answer: ReturnType<typeof historyOf>): void {
  learnText(s, answer);
  if ('said' in answer) for (const l of answer.said) if ('fen' in l) hisSide(s, l.fen, l.his_color);
}

export function historyOf(d: HistoryData, input: Input) {
  const what = oneOf(input, 'what', HISTORY);
  if (!what) throw new Refusal(`what must be one of ${HISTORY.join(', ')}.`, 'bad_tool_input');
  const id = strArg(input, 'id', 80, false);
  return what === 'training' ? training(d, input) : what === 'lessons' ? lessons(d, input, id) : what === 'talks' ? talks(d, input, id) : openings(d, input);
}
