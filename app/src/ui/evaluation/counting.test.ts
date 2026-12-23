import { describe, expect, it } from 'vitest';
import { noSpotsText, stillCountingText } from './counting';

describe('stillCountingText: the note while saved games wait for the recount', () => {
  it('says how many games are left', () => {
    expect(stillCountingText(3)).toBe('Still counting: 3 games to go.');
    expect(stillCountingText(1)).toBe('Still counting: 1 game to go.');
    expect(noSpotsText(1)).toBe('This fills in as your games are counted.');
    expect(noSpotsText(0)).toBe('No costly mistake with a pattern yet.');
  });

  it('says nothing once every game is counted', () => {
    expect(stillCountingText(0)).toBeNull();
  });
});
