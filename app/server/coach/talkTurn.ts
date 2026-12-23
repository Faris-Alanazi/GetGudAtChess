// One message of an open talk about his chess: on the Coach page and beside his evaluation, one and the same talk. The coach is
// told what day it is, what he has played since his last message and what the page has said by itself. Everything else it looks
// up with its tools (talkTools.ts).
import type { ProfileSpeed } from '../../src/contracts/types';
import { turnOf } from './bill';
import type { ChatDeps, ChatRequest } from './chat';
import type { Part } from './claude';
import { coachSettings } from './data';
import { EVALUATION_SPEEDS, evaluationOf, exampleGames } from './evaluation';
import { dayOf, gameRow, type Saved } from './findGames';
import { PAGES_FOR, systemOf } from './handbook';
import { savedGames, savedTraining } from './playerData';
import { readerFor } from './reader';
import { giveReply } from './reply';
import { readSaid, saidNote } from './said';
import { addHis, sessionFor, type CoachSessionRecord, type Emit } from './session';
import { knowMistakes } from './sides';
import { talkOf } from './talkTools';
import { toneNote } from './tone';
import { toolDefsFor } from './toolDefs';
import { learn } from './toolKit';
import { runTool } from './tools';

const SENTENCES = 4;
/** "Tell me more" under the explanation of his evaluation. */
const SENTENCES_EXPLAIN = 6;
/** Room for thinking, tool calls and words together. */
const ROOM = 12_000;
const MAX_LETTERS = 2000;
/** Of the games he has played meanwhile, this many are told one by one. */
const NEW_GAMES = 3;

const two = (n: number) => String(n).padStart(2, '0');
/** The day is written as the tools want it: "this week" becomes a first day. */
function nowNote(now: number): string {
  const d = new Date(now);
  return `[Now] ${d.toLocaleDateString('en-US', { weekday: 'long' })}, ${dayOf(now)}, ${two(d.getHours())}:${two(d.getMinutes())}.`;
}

/** What he has played since his last message: the player file of this talk is older than that. */
function newGames(s: CoachSessionRecord, d: Saved): string {
  const before = s.latestGameAt;
  s.latestGameAt = d.games.reduce((t, g) => Math.max(t, g.playedAt), before ?? 0);
  if (before === undefined) return '';
  const fresh = d.games.filter((g) => g.playedAt > before).sort((a, b) => b.playedAt - a.playedAt);
  if (!fresh.length) return '';
  const rows = fresh.slice(0, NEW_GAMES).map((g) => gameRow(g, d));
  learn(s, rows);
  return `[New games] The player has finished ${fresh.length} game${fresh.length === 1 ? '' : 's'} since their last message${fresh.length > rows.length ? `, the newest ${rows.length} of them` : ''}: ${JSON.stringify(rows)}\nThe player file you have is older than that: get_player_file gives the numbers of now.`;
}

const speedOf = (raw: unknown): ProfileSpeed | undefined => EVALUATION_SPEEDS.find((x) => x === raw);

/** "Tell me more" on the Progress page: its numbers, and two moments of his own games that show the costliest mistake. */
async function explainNote(s: CoachSessionRecord, d: Saved, speed: ProfileSpeed, said: boolean): Promise<string> {
  const numbers = evaluationOf({ ...d, ...(await savedTraining()) }, speed);
  const examples = exampleGames(d, speed);
  learn(s, [numbers, examples]);
  knowMistakes(s, examples);
  return [
    `[Explain the evaluation] The player reads their evaluation on the Progress page and wants to hear more about it. ${said
      ? 'The page has just given the short explanation above, in your name: do not say it again, go deeper.'
      : 'Nothing was explained yet: begin with what matters most.'}`,
    `The numbers of that page: ${JSON.stringify(numbers)}`,
    ...(examples.length ? [`The costliest mistake in the player's own games: ${JSON.stringify(examples)}`] : []),
  ].join('\n');
}

export async function runTalkTurn(req: ChatRequest, emit: Emit, { stream, engine }: ChatDeps): Promise<CoachSessionRecord> {
  const { chatModel } = await coachSettings();
  const s = await sessionFor(req.sessionId, 'talk', undefined, chatModel);
  const talk = talkOf(s);
  await talk.load();

  const words = String(req.message ?? '').slice(0, MAX_LETTERS).trim() || 'Go on.';
  const said = readSaid(req.said), speed = speedOf(req.explain), games = await savedGames();
  const told = [nowNote(games.now), await toneNote(s), newGames(s, games), saidNote(said), speed ? await explainNote(s, games, speed, !!said.length) : '', words];
  addHis(s, req.said, words, {});
  s.messages.push({ role: 'user', content: told.filter(Boolean).map((text): Part => ({ type: 'text', text })) });

  return turnOf(s, emit, async () => giveReply({
    s, emit, stream,
    ask: { system: await systemOf(s, PAGES_FOR.talk), tools: toolDefsFor('talk'), messages: s.messages, maxTokens: ROOM, effort: 'medium', grows: true },
    cap: speed ? SENTENCES_EXPLAIN : SENTENCES,
    // the game that is talked about can be another one after every tool
    reader: () => readerFor(s, talk.bits())(),
    run: (name, input, out) => runTool({ s, engine, emit: out }, name, input, talk.tools),
  }));
}
