import { describe, expect, it } from 'vitest';
import { wheelStepper } from './wheel';

describe('stepping through the moves with the mouse wheel', () => {
  it('one notch of a mouse wheel is one step, down is forward', () => {
    const s = wheelStepper();
    expect(s(100)).toBe(1);
    expect(s(-100)).toBe(-1);
  });

  it('small trackpad deltas add up to one step, never many', () => {
    const s = wheelStepper(50);
    expect([s(10), s(10), s(10), s(10)]).toEqual([0, 0, 0, 0]);
    expect(s(10)).toBe(1);
    expect(s(10)).toBe(0);
  });

  it('a change of direction starts counting again', () => {
    const s = wheelStepper(50);
    expect(s(40)).toBe(0);
    expect(s(-40)).toBe(0);
    expect(s(-10)).toBe(-1);
  });

  it('a wheel that counts in lines steps once per notch', () => {
    const s = wheelStepper();
    expect(s(3, 1)).toBe(1);
  });

  it('no movement, no step', () => {
    expect(wheelStepper()(0)).toBe(0);
  });
});
