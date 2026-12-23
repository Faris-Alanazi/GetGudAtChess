// What he picks on the Settings page for the coach, and what is kept of it.
import { describe, expect, it } from 'vitest';
import { withChoices, type CoachSettings } from './data';

const cur: CoachSettings = { id: 'coach', chatModel: 'claude-sonnet-5-6', effort: 'medium', dailyCapUsd: 5, voiceId: 'JBFqnCBsd6RMkjVDRZzb', voiceName: 'George' };

describe('the coach in Settings', () => {
  it('another model begins at the level that is best for it', () => {
    expect(withChoices(cur, { chatModel: 'claude-opus-5-6' })).toEqual({ ...cur, chatModel: 'claude-opus-5-6', effort: 'low' });
    expect(withChoices({ ...cur, effort: 'max' }, { chatModel: 'claude-haiku-5-5' })).toMatchObject({ chatModel: 'claude-haiku-5-5', effort: 'high' });
  });
  it('his own level stays, whatever else he changes, also when he picks the same model once more', () => {
    const mine = withChoices(cur, { effort: 'xhigh' });
    expect(mine).toEqual({ ...cur, effort: 'xhigh' });
    expect(withChoices(mine, { dailyCapUsd: 3 }).effort).toBe('xhigh');
    expect(withChoices(mine, { chatModel: cur.chatModel }).effort).toBe('xhigh');
    expect(withChoices(cur, { chatModel: 'claude-opus-5-6', effort: 'high' })).toMatchObject({ chatModel: 'claude-opus-5-6', effort: 'high' });
  });
  it('nonsense changes nothing', () => {
    expect(withChoices(cur, { chatModel: 'gpt-9', dailyCapUsd: 4000, voiceId: '../x', voiceName: 7 })).toEqual(cur);
    expect(withChoices({ ...cur, effort: 'xhigh' }, { effort: 'ultra' }).effort).toBe('xhigh');
    expect(withChoices(cur, {})).toEqual(cur);
  });
});
