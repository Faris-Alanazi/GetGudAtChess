import { describe, expect, it } from 'vitest';
import { toolDefsFor } from '../../server/coach/toolDefs';
import type { CoachMode } from './protocol';
import { MODE_WORDS, TOOL_WORDS } from './toolWords';

describe('the words for the coach\'s tools in Settings', () => {
  it('every tool he has in any kind of talk has words, and no words are left over', () => {
    const has = new Set((Object.keys(MODE_WORDS) as CoachMode[]).flatMap((m) => toolDefsFor(m).map((t) => t.name)));
    expect([...has].filter((n) => !TOOL_WORDS[n])).toEqual([]);
    expect(Object.keys(TOOL_WORDS).filter((n) => !has.has(n))).toEqual([]);
  });
});
