import { describe, expect, it } from 'vitest';
import { counts, grade, report, type Phrase } from './grade';
import build from './phrases.build.json';
import more from './phrases.score.json';
import final from './phrases.final.json';

const known = [...build, ...more] as Phrase[];
const show = (process.env.HEAR_SHOW ?? '').split(',').filter(Boolean);
const clear = (ps: Phrase[]) => ps.filter((p) => p.sure === 'clear');

describe('what he means, on sentences written down by somebody else', () => {
  it('the 466 it was built with', () => {
    const n = counts(known);
    if (show.length) console.log(`known: ${JSON.stringify(n)}\n${report(known, show as never)}`);
    expect(n.bad / known.length).toBeLessThan(0.01);
    expect(n.good / known.length).toBeGreaterThan(0.5);
  });
  // Whoever works on the rules never reads these: only then the number is honest (HEAR_SCORE=1 prints it). Half of them are long
  // stories: those are passed on to the coach's AI, or he is asked. What must be rare is to be sure and wrong.
  it('200 it has never seen', () => {
    const all = final as Phrase[];
    const n = counts(all);
    if (process.env.HEAR_SCORE) console.log(`never seen: ${JSON.stringify(n)}, the clear ones: ${JSON.stringify(counts(clear(all)))}`);
    expect(n.bad / all.length).toBeLessThan(0.025);
    expect(n.good / all.length).toBeGreaterThan(0.18);
  });
  it('is quick', () => {
    const t = performance.now();
    for (const p of known.slice(0, 60)) grade(p);
    expect((performance.now() - t) / 60).toBeLessThan(60);
  });
});
