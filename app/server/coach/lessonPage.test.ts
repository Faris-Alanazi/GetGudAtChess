// The examples on the coach's page for a lesson (coach/handbook/lesson.md) are held against the code: every step in them goes
// through at the first try, and every sentence in them may be said. A page that teaches what the code stops would only cost him time.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { takeSentences } from './check';
import type { Scene } from './lessonFacts';
import { guard, repeats } from './lessonGuard';
import { promisesOnly } from './lessonHear';
import { heardIn, readStep } from './lessonStep';
import { MADE_UP_TEST, sceneAt } from './madeUp';

const page = readFileSync(fileURLToPath(new URL('../../coach/handbook/lesson.md', import.meta.url)), 'utf8');

const WHERE: [RegExp, (asked: string) => Scene][] = [
  [/in mind with/, (asked) => sceneAt('A.mind', { asked })],
  [/worried about/, (asked) => sceneAt('A.show_fear', { asked, before: undefined })],
  [/play next\?/, (asked) => sceneAt('A.show_plan', { asked, before: undefined })],
  [/^They tried/, (title) => sceneAt('A.find', { asked: 'What do they play?', before: undefined, tries: ['e1g1'], talk: [{ who: 'you', text: 'he castles' }, { who: 'coach', text: /said: "(.+)$/.exec(title)![1] }] })],
  [/What do they play/, (asked) => sceneAt('A.find', { asked, before: undefined })],
  [/Is \.\.\.Nxd5 safe now/, (asked) => sceneAt('test', { asked, test: MADE_UP_TEST })],
  [/can be taken back/, () => sceneAt('A.show_plan')],
  [/No question is open/, () => sceneAt('why', { hidden: true, asked: undefined })],
];

interface Example { x: Scene; words: string; does: string }
const examples: Example[] = page.slice(page.indexOf('# Examples')).split('\n## ').slice(1).flatMap((part) => {
  const [title, ...lines] = part.split('\n');
  const where = WHERE.find(([re]) => re.test(title));
  if (!where) throw new Error(`no scene for "${title}"`);
  return lines.filter((l) => l.startsWith('- ')).map((l) => {
    const m = /^- "(.+?)" -> (.+)$/.exec(l);
    if (!m) throw new Error(`cannot read: ${l}`);
    return { x: where[1](title.replace(/^"|"$/g, '')), words: m[1], does: m[2] };
  });
});
/** 'answer, mind win, say "So."' as the call it stands for. */
function callOf(does: string): Record<string, unknown> | null {
  const say = /say "(.+)"$/.exec(does)?.[1];
  const parts = does.replace(/,? ?say ".+"$/, '').split(', ').filter(Boolean);
  if (!parts.length) return null;
  const [first, ...rest] = parts;
  const [d, v] = first.split(' ');
  return { do: d, ...(v ? { [d]: v } : {}), ...Object.fromEntries(rest.map((r) => { const [k, x] = r.split(' '); return [k, k === 'yes' ? x === 'true' : x]; })), ...(say ? { say } : {}) };
}

describe('the examples on the lesson page', () => {
  it('are all there, for every question', () => {
    expect(examples.length).toBeGreaterThan(40);
    expect(new Set(examples.map((e) => e.x.open))).toEqual(new Set(['mind', 'show_fear', 'show_plan', 'find', 'test', 'soon']));
  });

  for (const { x, words, does } of examples) {
    const call = callOf(does);
    if (call) {
      it(`${x.open}: "${words}" -> ${does}`, () => {
        const r = readStep(call, x, words);
        expect(r).toMatchObject({ ok: true });
        if (!r.ok || 'ask' in r) return;
        expect(r.step.do).toBe(call.do);
        if (call.mind) expect(r.step).toMatchObject({ mind: call.mind });
        if (call.move) expect(r.step).toHaveProperty('uci');
        if (call.reply) expect(r.step).toHaveProperty('reply');
        expect(r.say).toBe(call.say);
      });
    } else {
      it(`${x.open}: "${words}" gets a sentence that may be said`, () => {
        const { sentences } = takeSentences(/^say "(.+)"$/.exec(does)![1], true);
        expect(sentences.length).toBeLessThan(3);
        for (const s of sentences) {
          const h = heardIn(x, words);
          expect([s, guard(s, h), repeats(s, h), promisesOnly(s)]).toEqual([s, null, false, false]);
        }
      });
    }
  }
});
