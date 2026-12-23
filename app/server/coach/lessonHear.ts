// A question of the lesson is open, and he said something the page's own rules were not sure about. The coach reads it: his
// words become a step, or he hears a short sentence that gives nothing away. The coach is not told the answer at all, and
// code reads every sentence before he does. At most three calls, then a safe line. The question stays open until he has
// answered it or leaves it.
import { notationToWords } from '../../src/coach/protocol';
import { pay } from './bill';
import { takeSentences } from './check';
import { askClaude, brokenReply, keepOf, textOf, type Ask, type Part, type Sent, type StreamFn } from './claude';
import { LESSON_ASKS, pagesPart } from './handbook';
import { openMessage, type Scene } from './lessonFacts';
import { guard, repeats, type Asked } from './lessonGuard';
import { LESSON_STEP, heardIn, readStep } from './lessonStep';
import { addLine, report, type CoachSessionRecord, type Emit } from './session';

const MAX_CALLS = 3;
const MAX_SENTENCES = 2;
/** Room for thinking and words together. */
const ROOM = 4000;

const WHICH_MOVE = 'I\'m not sure which move you mean. Name the piece and its square, or play it on the board.';
/** Said when the coach found nothing it may say. */
export const SAFE_LINES: Record<Asked, string> = {
  mind: 'I\'m not sure I got that. Say it in other words, or press one of the buttons.',
  show_plan: WHICH_MOVE, show_fear: WHICH_MOVE, find: WHICH_MOVE,
  test: 'I\'m not sure I got that. Just say yes or no.',
  soon: 'I\'m not sure I got that. Say it in other words.',
};

/** "Understood", or a promise, without the step that does it: he would wait for something that never comes. */
const UNDERSTOOD = /^(ok(ay)?|alright|right)?[,. ]*(got it|i see|understood|noted|so (you|it was|that was)|you (wanted|thought|felt|didn't see|did not see|had no|were (worried|afraid|scared|in a hurry)))\b/i;
const PROMISE = /\b(i'll|i will|let me|here's|here is) (show|tell|give|explain|play|skip|go on|move on)\b/i;
const LATER = /\b(after|when|once|later|until|as soon as)\b/i;
export function promisesOnly(sentence: string): boolean {
  const t = sentence.replace(/’/g, '\'');
  return UNDERSTOOD.test(t) || (PROMISE.test(t) && !LATER.test(t));
}
const DO_IT = '[App check] Not shown yet. Words alone do nothing here: the question stays open. If the player answered it, or asked for something one of the steps does, call lesson_step now. If they did neither, say your sentence once more.';
const SAY_IT = '[App check] The player has heard nothing yet. Call lesson_step, or say one short sentence to the player.';

const text = (t: string): Part => ({ type: 'text', text: t });

export interface Listening { s: CoachSessionRecord; scene: Scene; words: string; emit: Emit; stream: StreamFn }

export async function hearHim({ s, scene, words, emit, stream }: Listening): Promise<void> {
  const messages: Sent[] = [{ role: 'user', content: [text(openMessage(scene, words))] }];
  const ask: Ask = { system: [pagesPart(LESSON_ASKS)], tools: [LESSON_STEP], oneTool: true, messages, maxTokens: ROOM, effort: 'low' };
  const heard = heardIn(scene, words);
  /** The reading the coach was asked to think over. Sent once more, it stands. */
  let doubted = '';
  let nudged = false;
  const say = (x: string) => {
    const shown = notationToWords(x);
    const line = addLine(s, { role: 'coach', text: shown });
    emit({ type: 'sentence', id: line.id, text: shown });
  };

  /** Null when it is done, else what to tell the coach. */
  const onStep = async (raw: unknown, beside: string): Promise<string | null> => {
    const input = { say: beside, ...(raw as Record<string, unknown> | null) };
    const { say: _, ...reading } = input;
    const key = JSON.stringify(reading);
    const r = readStep(input, scene, words, key === doubted);
    if (!r.ok) {
      if (r.soft) doubted = key;
      else await report(s, emit, { kind: 'bad_tool_input', tool: LESSON_STEP.name, attempted: JSON.stringify(raw ?? null), reason: r.why });
      return r.soft ? `${r.why} If you are sure that they mean it, send the same step again.` : r.why;
    }
    if ('ask' in r) say(r.ask);
    else {
      if (r.say) addLine(s, { role: 'coach', text: r.say });
      emit({ type: 'action', action: { type: 'lesson', step: r.step, ...(r.say ? { say: r.say } : {}) } });
    }
    return null;
  };

  const onWords = async (all: string[]): Promise<string | null> => {
    if (!all.length) return SAY_IT;
    const own = all.filter((x) => !repeats(x, heard)).slice(0, MAX_SENTENCES);
    // it only asked the open question again: the page does that better
    if (!own.length) return onStep({ do: 'repeat' }, '');
    if (!nudged && scene.open !== 'soon' && own.some(promisesOnly)) {
      nudged = true;
      return DO_IT;
    }
    const stopped = own.flatMap((x) => { const why = guard(x, heard); return why ? [{ x, why }] : []; });
    for (const { x, why } of stopped) await report(s, emit, { kind: 'withheld_sentence', attempted: x, reason: why });
    const fine = own.filter((x) => !stopped.some((b) => b.x === x));
    if (!fine.length) return `[App check] Not shown: "${stopped[0].x}" ${stopped[0].why} Say it in another way, without judging and without naming anything new, or call lesson_step.`;
    fine.forEach(say);
    return null;
  };

  try {
    for (let call = 0; call < MAX_CALLS; call++) {
      const reply = await askClaude(stream, s, ask);
      await pay(s, reply);
      if (brokenReply(reply)) continue;
      if (reply.stop_reason === 'refusal') {
        await report(s, emit, { kind: 'refusal', attempted: '(the model declined)', reason: 'The model declined to answer.' });
        break;
      }
      const kept = keepOf(reply);
      if (kept) messages.push({ role: 'assistant', content: kept });
      const uses = (kept ?? []).filter((b) => b.type === 'tool_use');
      const note = !uses.length ? await onWords(takeSentences(textOf(reply), true).sentences)
        : reply.stop_reason === 'tool_use' ? await onStep(uses[0].input, textOf(reply)) : 'Not run: the reply was cut off. Send it again.';
      if (note === null) return;
      messages.push({
        role: 'user',
        content: uses.length ? uses.map((u, k): Part => ({ type: 'tool_result', tool_use_id: u.id, content: k ? 'Not run: one step at a time.' : note, is_error: true })) : [text(note)],
      });
    }
    const line = SAFE_LINES[scene.open ?? 'soon'];
    await report(s, emit, { kind: 'fallback_line', attempted: words, reason: `No step and no sentence that may be said; the app said instead: "${line}"` });
    say(line);
  } finally {
    s.messages.push(...messages);   // never sent again: kept so that it can be read
  }
}
