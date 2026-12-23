import { describe, expect, it } from 'vitest';
import { trained } from './clock';

const SEC = 1000;
const look = (p: Partial<Parameters<typeof trained>[0]>) => trained({ last: 1000 * SEC, now: 1005 * SEC, acted: 1003 * SEC, front: true, ...p });

describe('which time counts as training', () => {
  it('the time since the last look, while the page is in front and he does something', () => {
    expect(look({})).toBe(5 * SEC);
  });
  it('two minutes of thinking count, then the clock stands still until he does something again', () => {
    expect(look({ acted: 890 * SEC })).toBe(5 * SEC);
    expect(look({ acted: 884 * SEC })).toBe(0);
  });
  it('nothing while another window is in front', () => {
    expect(look({ front: false })).toBe(0);
  });
  it('a computer that slept in between does not add hours', () => {
    expect(look({ now: 9000 * SEC, acted: 9000 * SEC })).toBe(10 * SEC);
  });
  it('a clock that was set back adds nothing', () => {
    expect(look({ now: 900 * SEC, acted: 900 * SEC })).toBe(0);
  });
});
