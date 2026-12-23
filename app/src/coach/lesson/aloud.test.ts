import { describe, expect, it } from 'vitest';
import { pickVoice, spoken } from './aloud';

describe('the coach reads aloud', () => {
  it('says moves in words, never as letters and signs', () => {
    expect(spoken('After ...Qxf2+ you play Kxf2 and win the queen.')).toBe('After queen takes on f2, check you play king takes on f2 and win the queen.');
    expect(spoken('...dxc4.')).toBe('pawn takes on c4.');
    expect(spoken('You were right to worry: ...Nxd1 would have won the queen.')).toBe('You were right to worry: knight takes on d1 would have won the queen.');
    expect(spoken('Your knight can be taken.')).toBe('Your knight can be taken.');
  });
  it('uses only a voice of this computer, and only an English one', () => {
    const v = (name: string, lang: string, localService: boolean, def = false) => ({ name, lang, localService, default: def });
    expect(pickVoice([v('Far away', 'en-US', false, true), v('Zira', 'en-US', true)])?.name).toBe('Zira');
    expect(pickVoice([v('Hoda', 'ar-SA', true, true), v('David', 'en-AU', true), v('Zira', 'en-GB', true)])?.name).toBe('Zira');
    expect(pickVoice([v('Zira', 'en-US', true), v('Mark', 'en-US', true, true)])?.name).toBe('Mark');
    expect(pickVoice([v('Far away', 'en-US', false, true), v('Hoda', 'ar-SA', true)])).toBeNull();
    expect(pickVoice([])).toBeNull();
  });
});
