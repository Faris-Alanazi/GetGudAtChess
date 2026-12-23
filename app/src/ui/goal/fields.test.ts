// The two goal fields: a rating and a date.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dateFromInput, dateInput, readGoal } from './fields';

const NOW = new Date(2027, 2, 10, 15, 30).getTime(); // 10 March 2027, afternoon

describe('date fields', () => {
  it('write a time as a local date, and nothing for "no date"', () => {
    expect(dateInput(new Date(2027, 2, 5, 23, 59).getTime())).toBe('2027-03-05');
    expect(dateInput(0)).toBe('');
  });
  it('read a date back as local midnight', () => {
    expect(dateFromInput('2027-03-05')).toBe(new Date(2027, 2, 5).getTime());
  });
  it('read nothing from an empty or impossible date', () => {
    expect(dateFromInput('')).toBeNull();
    expect(dateFromInput('2027-13-40')).toBeNull();
    expect(dateFromInput('2027-02-30')).toBeNull();
    expect(dateFromInput('soon')).toBeNull();
  });
});

describe('readGoal', () => {
  it('reads a rating from 100 to 3500 with a date after today', () => {
    expect(readGoal('1200', '2027-12-31', NOW)).toEqual({ rating: 1200, date: new Date(2027, 11, 31).getTime() });
    expect(readGoal(' 100 ', '2027-03-11', NOW)?.rating).toBe(100);
    expect(readGoal('3500', '2027-03-11', NOW)?.rating).toBe(3500);
  });
  it('is asked, not the browser: a field with steps of 50 would refuse 1225', () => {
    expect(readGoal('1225', '2027-12-31', NOW)?.rating).toBe(1225);
    const form = readFileSync(new URL('./GoalForm.tsx', import.meta.url), 'utf8');
    if (/step=\{(?!1\})/.test(form)) expect(form).toMatch(/<form\s+noValidate/);
  });
  it('is saved by one button only: "Remove goal" in the same form asks first, and must not save', () => {
    const kit = readFileSync(new URL('../kit/index.tsx', import.meta.url), 'utf8');
    expect(kit).toMatch(/export function Button\(\{[^)]*type = 'button'/);
  });
  it('is not a goal yet without a sensible rating', () => {
    for (const rating of ['', 'abc', '99', '3501', '1200.5', '-1200']) expect(readGoal(rating, '2027-12-31', NOW)).toBeNull();
  });
  it('is not a goal yet when the date is missing, today or in the past', () => {
    for (const date of ['', '2027-03-10', '2026-12-31']) expect(readGoal('1200', date, NOW)).toBeNull();
  });
});
