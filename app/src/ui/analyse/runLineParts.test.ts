import { describe, expect, it } from 'vitest';
import { runLinePct, runLineWords, showsRunLine } from './runLineParts';

describe('showsRunLine', () => {
  it('shows while a run is going or paused', () => {
    expect(showsRunLine('running', '/')).toBe(true);
    expect(showsRunLine('paused', '/games')).toBe(true);
  });
  it('hides when nothing is running', () => {
    expect(showsRunLine('idle', '/')).toBe(false);
    expect(showsRunLine('finished', '/')).toBe(false);
    expect(showsRunLine('stopped', '/')).toBe(false);
  });
  it('hides on the page that already shows the run in full', () => {
    expect(showsRunLine('running', '/analyse')).toBe(false);
    expect(showsRunLine('paused', '/analyse')).toBe(false);
  });
});

describe('runLineWords', () => {
  it('names a run that is going', () => {
    expect(runLineWords('running', null)).toBe('Analysing');
  });
  it('names a run the player paused', () => {
    expect(runLineWords('paused', null)).toBe('Paused');
  });
  it('says so when the run stopped by itself and waits for the player', () => {
    expect(runLineWords('paused', 'server')).toBe('Paused: needs you');
    expect(runLineWords('paused', 'save')).toBe('Paused: needs you');
    expect(runLineWords('paused', 'engine')).toBe('Paused: needs you');
  });
});

describe('runLinePct', () => {
  it('is 0 before any number is known', () => {
    expect(runLinePct(null)).toBe(0);
    expect(runLinePct({ positionsDone: 0, positionsTotal: 0 })).toBe(0);
  });
  it('is the share of positions done, as a whole number', () => {
    expect(runLinePct({ positionsDone: 30, positionsTotal: 120 })).toBe(25);
    expect(runLinePct({ positionsDone: 1, positionsTotal: 3 })).toBe(33);
  });
  it('never goes past the ends', () => {
    expect(runLinePct({ positionsDone: 130, positionsTotal: 120 })).toBe(100);
    expect(runLinePct({ positionsDone: -5, positionsTotal: 120 })).toBe(0);
  });
});
