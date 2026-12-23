// One number of his in full, found by the words he and the coach read on the page. Made-up games only.
import { describe, expect, it } from 'vitest';
import { COUNTS } from '../../src/eval/names';
import { PARTS } from '../../src/eval/parts';
import { madeUpPlayer } from './madeUp';
import { skillDetails } from './skillDetails';

const NOW = new Date(2027, 2, 10, 12).getTime();
const saved = { ...madeUpPlayer(NOW, 40), book: null, now: NOW };

describe('one number in full', () => {
  it('is found by the part of the game it stands for, by what it counts, and by its own name', () => {
    const ids = PARTS.flatMap((p) => [p.main, ...(p.more ?? [])]);
    for (const id of ids) expect(skillDetails(saved, COUNTS[id]), id).toMatchObject({ counts: COUNTS[id] });
    for (const p of PARTS) expect(skillDetails(saved, p.name), p.name).toMatchObject({ counts: COUNTS[p.main] });
    expect(skillDetails(saved, 'seeing their THREATS')).toMatchObject({ counts: COUNTS.threat_awareness, him: expect.any(String), verdict: expect.any(String) });
  });

  it('a piece of the name is enough; what is not there comes back with all names', () => {
    expect(skillDetails(saved, 'checkmates in 1')).toMatchObject({ counts: COUNTS.checkmating });
    expect(skillDetails(saved, 'juggling').error).toMatch(/^No skill called "juggling"\. Skills: /);
  });
});
