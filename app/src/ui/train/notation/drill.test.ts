import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_MS } from '../../../notation/timing';
import { BIG_FADE_MS, BIG_SHOW_MS, PAUSED, RIGHT_MS, WRONG_MS, drillKey, drillStep, pausesOn, showFor, timeTaken, timeoutIn, type Drill, type DrillEvent } from './drill';
import { DEFAULT_SETTINGS } from './settings';

const run = (d: Drill, ...events: DrillEvent[]) => events.reduce(drillStep, d);

describe('start and pause: no time counts while paused', () => {
  it('opens paused: nothing to answer, no time', () => {
    expect(PAUSED.phase).toBe('paused');
    expect(timeTaken(PAUSED, 5_000)).toBeNull();
  });

  it('Start shows the target and its time counts from then', () => {
    const d = run(PAUSED, { type: 'run', now: 1_000 });
    expect(d).toMatchObject({ phase: 'asking', since: 1_000, shown: 1 });
    expect(timeTaken(d, 2_400)).toBe(1_400);
  });

  it('a pause stops the time; Continue shows the same target again, its time from zero', () => {
    const paused = run(PAUSED, { type: 'run', now: 0 }, { type: 'pause' });
    expect(paused.phase).toBe('paused');
    expect(timeTaken(paused, 9_000)).toBeNull();
    expect(paused.done).toBe(false); // the same target comes back
    const again = drillStep(paused, { type: 'run', now: 50_000 });
    expect(again.shown).toBe(2); // the big target shows again
    expect(timeTaken(again, 51_200)).toBe(1_200); // not 51 s: the paused time never counts
  });

  it('a long pause between two answers counts nothing, however long', () => {
    const d = run(PAUSED, { type: 'run', now: 0 }, { type: 'pause' }, { type: 'run', now: 10 * MAX_MS });
    expect(timeTaken(d, 10 * MAX_MS + 800)).toBe(800);
  });

  it('pressing Start twice, or Pause twice, changes nothing', () => {
    const d = run(PAUSED, { type: 'run', now: 100 });
    expect(drillStep(d, { type: 'run', now: 900 })).toBe(d);
    const p = drillStep(d, { type: 'pause' });
    expect(drillStep(p, { type: 'pause' })).toBe(p);
  });
});

describe('answers', () => {
  it('an answer is shown for a moment: no second answer and no time meanwhile, then the next target', () => {
    const shown = run(PAUSED, { type: 'run', now: 0 }, { type: 'answer' });
    expect(shown.phase).toBe('showing');
    expect(timeTaken(shown, 300)).toBeNull();
    expect(drillStep(shown, { type: 'answer' })).toBe(shown);
    const next = drillStep(shown, { type: 'next', now: 400 });
    expect(next).toMatchObject({ phase: 'asking', since: 400, shown: 2, done: false });
    expect(timeTaken(next, 1_000)).toBe(600);
  });

  it('no answer is taken while paused', () => {
    expect(drillStep(PAUSED, { type: 'answer' })).toBe(PAUSED);
  });

  it('a pause while an answer shows: Continue brings the next target (that one was answered)', () => {
    const d = run(PAUSED, { type: 'run', now: 0 }, { type: 'answer' }, { type: 'pause' });
    expect(d).toMatchObject({ phase: 'paused', done: true });
    // the timer of the answer may still fire: it changes nothing while paused
    expect(drillStep(d, { type: 'next', now: 500 })).toBe(d);
    const again = drillStep(d, { type: 'run', now: 9_000 });
    expect(again).toMatchObject({ phase: 'asking', since: 9_000, done: false });
  });

  it('right shows for 0.4 s, wrong for 0.8 s', () => {
    expect(showFor(true)).toBe(RIGHT_MS);
    expect(showFor(false)).toBe(WRONG_MS);
    expect(RIGHT_MS).toBe(400);
    expect(WRONG_MS).toBe(800);
  });
});

describe('a new target (a setting changed, the games came in)', () => {
  it('while paused it waits for Start, and is not skipped then', () => {
    const d = run(PAUSED, { type: 'run', now: 0 }, { type: 'answer' }, { type: 'pause' }, { type: 'retarget', now: 1 });
    expect(d).toMatchObject({ phase: 'paused', done: false });
  });

  it('while running it shows at once, its time from then', () => {
    const d = run(PAUSED, { type: 'run', now: 0 }, { type: 'retarget', now: 700 });
    expect(d).toMatchObject({ phase: 'asking', since: 700, shown: 2 });
  });
});

describe('what pauses the drill', () => {
  it('changing the side, Real / Empty or Stay / Flash 1 s', () => {
    const s = DEFAULT_SETTINGS;
    expect(pausesOn(s, { ...s })).toBe(false);
    expect(pausesOn(s, { ...s, side: 'black' })).toBe(true);
    expect(pausesOn(s, { ...s, position: 'empty' })).toBe(true);
    expect(pausesOn(s, { ...s, show: 'flash' })).toBe(true);
  });

  it('keys: Space or Enter starts, Space or P pauses', () => {
    expect(drillKey({ key: ' ' }, false)).toBe('run');
    expect(drillKey({ key: 'Enter' }, false)).toBe('run');
    expect(drillKey({ key: ' ' }, true)).toBe('pause');
    expect(drillKey({ key: 'p' }, true)).toBe('pause');
    expect(drillKey({ key: 'P' }, true)).toBe('pause');
    expect(drillKey({ key: 'p' }, false)).toBe('run');
    // Enter while it runs keeps its own use (a focused square), other keys do nothing here
    expect(drillKey({ key: 'Enter' }, true)).toBeNull();
    expect(drillKey({ key: 'a' }, true)).toBeNull();
  });

  it('keys: not with Ctrl, Alt or Cmd, not while typing, and a held key does nothing more', () => {
    expect(drillKey({ key: 'p', ctrlKey: true }, true)).toBeNull();
    expect(drillKey({ key: ' ', metaKey: true }, false)).toBeNull();
    expect(drillKey({ key: ' ', altKey: true }, false)).toBeNull();
    expect(drillKey({ key: ' ', target: { tagName: 'input' } }, false)).toBeNull();
    expect(drillKey({ key: ' ', target: { tagName: 'DIV', isContentEditable: true } }, true)).toBeNull();
    expect(drillKey({ key: ' ', repeat: true }, true)).toBe('hold');
  });
});

describe('the big target over the board', () => {
  it('shows 1 s and fades in 0.3 s, as notation.css draws it', () => {
    expect(BIG_SHOW_MS).toBe(1000);
    expect(BIG_FADE_MS).toBe(300);
    const css = readFileSync(path.join(__dirname, 'notation.css'), 'utf8');
    expect(css).toContain(`animation: nt-flash ${(BIG_SHOW_MS + BIG_FADE_MS) / 1000}s`);
    // the fade starts at 1 s of the 1.3 s
    expect(css).toContain(`${Math.round((100 * BIG_SHOW_MS) / (BIG_SHOW_MS + BIG_FADE_MS))}% { opacity: 1; }`);
  });

  it('never takes a click: the page lets every click through it', () => {
    const page = readFileSync(path.join(__dirname, 'NotationPage.tsx'), 'utf8');
    const cover = page.slice(page.indexOf('data-cover="target"') - 200, page.indexOf('data-cover="target"'));
    expect(cover).toContain('pointer-events-none');
  });
});

describe('a time-out: no answer within a minute', () => {
  it('counts down only while the target is on screen', () => {
    const d = run(PAUSED, { type: 'run', now: 1_000 });
    expect(timeoutIn(d, 11_000)).toBe(MAX_MS - 10_000);
    expect(timeoutIn(d, 1_000 + 2 * MAX_MS)).toBe(0);
    expect(timeoutIn(PAUSED, 5_000)).toBeNull();
    expect(timeoutIn(run(d, { type: 'answer' }), 5_000)).toBeNull();
  });
  it('pauses the drill; the next start brings a new target, its time from zero', () => {
    const out = run(PAUSED, { type: 'run', now: 0 }, { type: 'timeout' });
    expect(out).toMatchObject({ phase: 'paused', since: null, done: true });
    expect(timeTaken(out, MAX_MS + 5)).toBeNull();
    expect(drillStep(out, { type: 'run', now: 70_000 })).toMatchObject({ phase: 'asking', since: 70_000, done: false });
  });
  it('does nothing unless a target is being asked', () => {
    for (const d of [PAUSED, run(PAUSED, { type: 'run', now: 0 }, { type: 'answer' })]) expect(drillStep(d, { type: 'timeout' })).toBe(d);
  });
});
