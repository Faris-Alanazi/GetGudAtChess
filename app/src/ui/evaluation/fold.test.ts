import { describe, expect, it } from 'vitest';
import { firstRows } from './fold';

describe('firstRows: how much of a list stands there before "Show all"', () => {
  it('shows the first few of a long list', () => {
    expect(firstRows(20, 3)).toBe(3);
    expect(firstRows(5, 3)).toBe(3);
  });

  it('never puts one single row behind the button', () => {
    expect(firstRows(4, 3)).toBe(4);
  });

  it('shows a short list whole', () => {
    expect(firstRows(3, 3)).toBe(3);
    expect(firstRows(0, 3)).toBe(0);
  });
});
