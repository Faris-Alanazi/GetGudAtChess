// The answer to this moment is out: now the coach may explain everything. It has the checked reason, the engine's lines and its
// tools, as in any other talk, and it does a step of the lesson when he asks for one. What is said about one moment is one
// thread, so that "and if they take back?" is understood.
import type { Color } from '../../src/contracts/types';
import { findMentions, playLine } from './check';
import { thinks, type Sent } from './claude';
import { addMark, markPunishingLine } from './drawing';
import type { GameBits } from './game';
import { LESSON_TELLS, systemOf } from './handbook';
import { goOnMessage, outMessage, type Scene } from './lessonFacts';
import type { Listening } from './lessonHear';
import { LESSON_LINE, lessonLine } from './lessonLine';
import { LESSON_STEP, readStep } from './lessonStep';
import type { CoachEngine } from './nodeEngine';
import { secretTools, withholds } from './playSecret';
import { readerFor } from './reader';
import { giveReply } from './reply';
import { addLine, report, type CoachSessionRecord, type Emit } from './session';
import { stopOf } from './stopSecret';
import { toolDefsFor } from './toolDefs';
import { learn, type ToolOutcome } from './toolKit';
import { runTool } from './tools';

/** He may be told everything now, but he is still listening, not reading. */
const SENTENCES = 4;
/** A thread longer than this begins afresh, with the facts and the last lines. */
const LONG = 40;

/** What was sent and answered about one moment, and the lines the coach knows from it; `told`: the better move of a stopped
 *  game stands in it. Gone when the app restarts. */
interface Thread { of: string; messages: Sent[]; known: Set<string>; told?: true }
const threads = new WeakMap<CoachSessionRecord, Thread>();

function threadOf(s: CoachSessionRecord, x: Scene): { t: Thread; first: boolean } {
  const of = `${x.m.gameId}:${x.m.ply}:${x.m.uci}`;
  const old = threads.get(s);
  if (old?.of === of && old.messages.length && old.messages.length < LONG) return { t: old, first: false };
  const t: Thread = { of, messages: [], known: new Set() };
  threads.set(s, t);
  return { t, first: true };
}

/** The board he sees, and everything the facts of this moment name: the coach may speak of it, and it is drawn in the right colour. */
function lookAt(s: CoachSessionRecord, { m, turn }: Scene, facts: string, kept: boolean, him?: Color): void {
  const ply = turn.fen === m.fenAfter ? m.ply : turn.fen === m.fenBefore ? m.ply - 1 : undefined;
  s.board = { fen: turn.fen, ply: ply ?? 0, inSideLine: false };
  s.view = { fen: turn.fen, ...(ply !== undefined ? { ply } : {}) };
  const lines = [...(kept ? [] : [playLine(m.fenBefore, m.best.line.slice(0, 8))]), playLine(m.fenAfter, m.refutation.slice(0, 8))];
  learn(s, [m.fenBefore, m.fenAfter, m.prev?.fen, ...lines.map((l) => (l.ok ? l.moves.map((x) => [x.san, x.fenAfter]) : [])), findMentions(facts).map((x) => x.text)], him);
  const book = (s.marks ??= {});
  addMark(book, m.fenBefore, m.san, 'bad');
  if (!kept) addMark(book, m.fenBefore, m.best.san, 'good');
  markPunishingLine(book, m.fenAfter, m.refutation);
}

export async function tellHim({ s, scene, words, emit, stream, bits, engine }: Listening & { bits: GameBits; engine: CoachEngine }): Promise<void> {
  const { t, first } = threadOf(s, scene);
  const stop = stopOf(scene, words), secret = stop?.secret;
  const facts = first ? outMessage(scene, words, stop) : goOnMessage(scene, words, t.known, t.told ? '' : stop?.note);
  if (stop && !secret) t.told = true;
  lookAt(s, scene, facts, !!secret, bits.game?.playerColor);
  for (const l of scene.turn.talk) t.known.add(l.text);
  if (words) t.known.add(words);
  const from = t.messages.length;
  t.messages.push({ role: 'user', content: [{ type: 'text', text: facts }] });

  const read = readerFor(s, bits);
  const reader = secret ? () => withholds(read(), secret) : read;
  const more = secret ? secretTools(secret) : {};
  const out: Emit = (e) => {
    if (e.type === 'sentence') t.known.add(e.text);
    emit(e);
  };
  const doStep = async (input: unknown): Promise<ToolOutcome> => {
    const r = scene.turn.reason ? { ok: false as const, why: 'The player has asked for nothing. Give the reason in words.' } : readStep(input, scene, words);
    if (!r.ok || 'ask' in r) {
      const why = r.ok ? 'There is no move to name now. Talk to the player about what they said.' : r.why;
      await report(s, emit, { kind: 'bad_tool_input', tool: LESSON_STEP.name, attempted: JSON.stringify(input ?? null), reason: why });
      return { content: why, isError: true };
    }
    const say = r.say && reader().read(r.say).ok ? r.say : undefined;
    if (say) {
      addLine(s, { role: 'coach', text: say });
      t.known.add(say);
    }
    out({ type: 'action', action: { type: 'lesson', step: r.step, ...(say ? { say } : {}) } });
    return { content: 'Done.', isError: false, ends: true };
  };

  try {
    await giveReply({
      s, emit: out, stream, reader, cap: SENTENCES, fallback: () => stop?.own, ...(scene.turn.reason ? { unasked: true as const } : {}),
      ask: { system: await systemOf(s, LESSON_TELLS), tools: toolDefsFor('lesson'), messages: t.messages, ...thinks(s), grows: true },
      run: (name, input, tell) => {
        const ctx = { s, ...bits, engine, emit: tell };
        return name === LESSON_STEP.name ? doStep(input)
          : name === LESSON_LINE.name ? lessonLine(ctx, scene, input, secret) : runTool(ctx, name, input, more);
      },
    });
  } finally {
    s.messages.push(...t.messages.slice(from));   // kept so that it can be read
  }
}
