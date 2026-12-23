// One reply of the coach, whatever the talk is about. Claude is asked, every sentence is read before he sees it, the tools are
// run and answered, and a sentence that was stopped is said again in other words. He always hears something. The talk keeps
// only what may be sent again: nothing empty, nothing broken, nothing that was declined.
import { notationToWords } from '../../src/coach/protocol';
import { pay } from './bill';
import { takeSentences } from './check';
import { askClaude, brokenReply, keepOf, type Ask, type Part, type StreamFn } from './claude';
import type { Reader } from './reader';
import { addLine, report, type CoachSessionRecord, type Emit } from './session';
import { refused, type ToolOutcome } from './toolKit';

/** Said when nothing it tried to say was right. */
export const FALLBACK_LINE = 'I cannot say that in a way I am sure about. Please ask me in other words.';
export const DECLINED_LINE = 'I cannot answer that one. Ask me something else about your chess.';
export const LOST_LINE = 'I lost my thread there. Please ask me that once more.';

const MAX_ROUNDS = 10;
const MAX_REPHRASE = 2;

/** Nearly the same words once more. After a stop the coach tends to begin again with what he has heard already. */
function sameWords(a: string, b: string): boolean {
  const [x, y] = [a, b].map((t) => new Set(t.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(' ').filter((w) => w.length > 2)));
  const [few, many] = x.size <= y.size ? [x, y] : [y, x];
  return few.size > 2 && [...few].filter((w) => many.has(w)).length / few.size >= 0.8;
}

export interface Turn {
  s: CoachSessionRecord;
  emit: Emit;
  stream: StreamFn;
  /** The request. `messages` ends with his message, and grows by what comes back. */
  ask: Ask;
  /** At most this many sentences are shown and spoken; the rest is dropped. */
  cap: number;
  /** Said when nothing it tried to say was right; left out: the line that asks him for other words. */
  fallback?: () => string | undefined;
  /** He has asked nothing: when the coach has nothing right to say, nothing is said. */
  unasked?: true;
  reader: () => Reader;
  run: (name: string, input: unknown, emit: Emit) => Promise<ToolOutcome>;
}

export async function giveReply(t: Turn): Promise<void> {
  const { s, ask: { messages } } = t;
  const his = messages.length - 1;
  let shown = 0;
  /** What he has heard of this reply. */
  const heard: string[] = [];
  /** Something came on the page without words: a question, a line, a position. */
  let acted = false;
  let stops = 0;
  const once = { more: false, speak: false };
  const has = (tool: string) => !!t.ask.tools?.some((x) => x.name === tool);
  const emit: Emit = (e) => {
    if (e.type === 'action' && e.action.type !== 'draw' && e.action.type !== 'clear_drawings') acted = true;
    t.emit(e);
  };
  const say = (text: string, r: Reader, draw?: ReturnType<Reader['draw']>) => {
    const line = addLine(s, { role: 'coach', text, ...r.at, ...(draw ? { draw } : {}) });
    emit({ type: 'sentence', id: line.id, text, ...r.at, ...(draw ? { draw } : {}) });
    shown++;
    heard.push(text);
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reader = t.reader();
    let buffer = '';
    let stopped: { sentence: string; reason: string } | undefined;
    const hear = (final: boolean) => {
      const { sentences, rest } = takeSentences(buffer, final);
      buffer = rest;
      for (const x of sentences) {
        if (stopped) return;
        if (shown >= t.cap) {
          s.droppedSentences = (s.droppedSentences ?? 0) + 1;   // never read, shown or spoken
          continue;
        }
        if (stops && heard.some((y) => sameWords(y, notationToWords(x)))) continue;   // he has heard that before the stop
        const r = reader.read(x);
        // read as written; shown and spoken in words
        if (r.ok) say(notationToWords(x), reader, reader.draw(x));
        else stopped = { sentence: x, reason: r.reason };
      }
    };
    const reply = await askClaude(t.stream, s, t.ask, (d) => { buffer += d; hear(false); }, () => hear(true));
    hear(true);
    await pay(s, reply);

    if (brokenReply(reply)) {
      if (shown || once.more) break;
      once.more = true;
      continue;
    }
    const w = stopped as { sentence: string; reason: string } | undefined;
    if (w) await report(s, emit, { kind: 'withheld_sentence', attempted: w.sentence, reason: w.reason });
    if (reply.stop_reason === 'refusal') {
      await report(s, emit, { kind: 'refusal', attempted: '(the model declined)', reason: 'The model declined to answer.' });
      messages.length = his;   // a talk that still holds what was declined is declined again
      if (!shown && !t.unasked) say(DECLINED_LINE, reader);
      return;
    }

    const kept = keepOf(reply);
    if (kept) messages.push({ role: 'assistant', content: kept });
    const calls = (kept ?? []).filter((b) => b.type === 'tool_use');
    const note = w
      ? `[App check] Your sentence "${w.sentence}" was stopped and not shown: ${w.reason} Everything you wrote after it was not shown either. Rephrase that point using only facts from your tools or legal moves on the board shown.${heard.length ? ` The player has heard: "${heard.join(' ')}" Go on from there, and do not say that again.` : ''}`
      : '';
    if (calls.length) {
      // cut off in the middle of a call: every call needs an answer, but none is run
      const whole = reply.stop_reason === 'tool_use';
      const results: Part[] = [];
      let over = false;
      for (const c of calls) {
        const out: ToolOutcome = !whole ? { content: 'Not run: the reply was cut off.', isError: true }
          : over ? { content: 'Not run: the turn is over.', isError: true }
            : !has(c.name) ? await refused({ s, emit }, c.name, c.input, `There is no tool called ${c.name} in this talk.`) : await t.run(c.name, c.input, emit);
        over ||= !!out.ends;
        results.push({ type: 'tool_result', tool_use_id: c.id, content: out.content, is_error: out.isError });
      }
      if (note) results.push({ type: 'text', text: note });
      messages.push({ role: 'user', content: results });
      if (over) return;
      if (w) stops++;
      if (whole) continue;
    } else if (w) {
      stops++;
      if (stops > MAX_REPHRASE && !shown && !t.unasked) {
        const safe = t.fallback?.() ?? FALLBACK_LINE;
        await report(s, emit, { kind: 'fallback_line', attempted: w.sentence, reason: 'Still wrong after 2 tries; a safe line was said instead.' });
        messages.push(
          { role: 'user', content: [{ type: 'text', text: `${note}\n[App check] Too many stopped sentences. The app said instead: "${safe}"` }] },
          { role: 'assistant', content: [{ type: 'text', text: safe }] },
        );
        say(safe, reader);
        return;
      }
      messages.push({ role: 'user', content: [{ type: 'text', text: note }] });
      if (stops > MAX_REPHRASE) return;   // what he heard before it was right: the reply ends there
      continue;
    }
    // it stopped without a word, as it sometimes does after a tool: asked once to speak
    if (shown || acted || once.speak || reply.stop_reason === 'max_tokens') break;
    once.speak = true;
    messages.push({ role: 'user', content: [{ type: 'text', text: '[App check] The player has heard nothing yet. Answer the player now, in words.' }] });
  }
  if (!shown && !acted && !t.unasked) say(LOST_LINE, t.reader());
}
