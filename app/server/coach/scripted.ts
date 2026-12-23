// Made-up replies for the tests: a Claude that plays back a script, one step for each call. No network, no key, no cost.
import type { Params, Reply, StreamFn } from './claude';

export interface Step {
  /** What it says, streamed in small pieces. */
  text?: readonly string[];
  tools?: { name: string; input: unknown }[];
  /** The reason it stopped, when it is not the usual one. */
  stop?: string;
  /** The call fails with this error before anything arrives. */
  fail?: unknown;
  /** The whole content, for replies that no `text` or `tools` can make. */
  content?: readonly unknown[];
  model?: string;
  usage?: Record<string, unknown>;
}

export interface Scripted extends StreamFn {
  calls: number;
  /** Every request as it was sent. */
  seen: Params[];
}

/** The last message of a request, as text to look through. */
export const lastSent = (p: Params): string => JSON.stringify(p.messages.at(-1));

/** After its last step it goes on saying the same. */
export function scripted(steps: Step[]): Scripted {
  const fn = (async (params, onText, onBlockEnd) => {
    const step = steps[Math.min(fn.calls, steps.length - 1)];
    fn.calls++;
    fn.seen.push(structuredClone(params));
    if (step.fail) throw step.fail;
    const content: unknown[] = step.content ? [...step.content] : [];
    if (step.text) {
      const full = step.text.join(' ');
      for (let k = 0; k < full.length; k += 7) onText(full.slice(k, k + 7));
      onBlockEnd();
      content.push({ type: 'text', text: full, citations: null });
    }
    (step.tools ?? []).forEach((t, k) => content.push({ type: 'tool_use', id: `toolu_${fn.calls}_${k}`, name: t.name, input: t.input }));
    return {
      id: `msg_${fn.calls}`, type: 'message', role: 'assistant', model: step.model ?? params.model, content,
      stop_reason: step.stop ?? (step.tools?.length ? 'tool_use' : 'end_turn'), stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...step.usage },
    } as unknown as Reply;
  }) as Scripted;
  fn.calls = 0;
  fn.seen = [];
  return fn;
}
