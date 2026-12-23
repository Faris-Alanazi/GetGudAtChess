import { describe, expect, it } from 'vitest';
import { sizeWords, whenMade } from './backups';

const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min).getTime();

describe('how a copy is named in Settings', () => {
  const now = at(2026, 12, 22, 23, 50);
  it('today and yesterday in words, by the date and not by 24 hours', () => {
    expect(whenMade(at(2026, 12, 22, 0, 5), now)).toBe('Today, 00:05');
    expect(whenMade(at(2026, 12, 21, 23, 59), now)).toBe('Yesterday, 23:59');
    expect(whenMade(at(2026, 12, 21, 9, 5), now)).toBe('Yesterday, 09:05');
  });
  it('older ones with the day of the week, and the year only when it is another one', () => {
    expect(whenMade(at(2026, 12, 20, 10, 32), now)).toBe('Sunday 20 December, 10:32');
    expect(whenMade(at(2025, 12, 28, 10, 32), at(2026, 1, 3, 8, 0))).toBe('Sunday 28 December 2025, 10:32');
  });
  it('the size', () => {
    expect(sizeWords({ records: 5042, bytes: 7_812_345 })).toBe('5,042 items, 7.8 MB');
    expect(sizeWords({ records: 1, bytes: 200 })).toBe('1 item, 0.1 MB');
  });
});
