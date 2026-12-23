// One tab at a time plays a game: the same paused game continued in two tabs lost the
// moves of the tab that saved first. The Play page holds a browser lock named after the game while it is open.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdGame } from './gameLock';

/** The browser's lock manager, shared by every tab of the app. */
function fakeLocks() {
  const held = new Set<string>();
  vi.stubGlobal('navigator', {
    locks: {
      async request(name: string, _o: { ifAvailable: boolean }, cb: (lock: object | null) => unknown) {
        await Promise.resolve();
        if (held.has(name)) return cb(null);
        held.add(name);
        try {
          return await cb({ name });
        } finally {
          held.delete(name);
        }
      },
    },
  });
  return held;
}
const tick = () => new Promise((r) => setTimeout(r, 5));

afterEach(() => vi.unstubAllGlobals());

describe('one tab at a time plays a game', () => {
  it('the tab that opens the game holds it', async () => {
    const held = fakeLocks();
    const onHeld = vi.fn();
    const onBusy = vi.fn();
    const stop = holdGame('play-1', onBusy, onHeld);
    await tick();
    expect(onHeld).toHaveBeenCalledTimes(1);
    expect(onBusy).not.toHaveBeenCalled();
    expect([...held]).toEqual(['getgud-game-play-1']);
    stop();
    await tick();
    expect([...held]).toEqual([]);
  });

  it('a game open in another tab: this tab hears it is busy and does not hold it', async () => {
    const held = fakeLocks();
    held.add('getgud-game-play-2'); // the other tab
    const onHeld = vi.fn();
    const onBusy = vi.fn();
    holdGame('play-2', onBusy, onHeld);
    await tick();
    expect(onBusy).toHaveBeenCalledTimes(1);
    expect(onHeld).not.toHaveBeenCalled();
  });

  it('the page closed and opened again at once (React\'s strict mode) keeps the lock: never "busy"', async () => {
    const held = fakeLocks();
    const first = { held: vi.fn(), busy: vi.fn() };
    const second = { held: vi.fn(), busy: vi.fn() };
    holdGame('play-3', first.busy, first.held)();
    const stop = holdGame('play-3', second.busy, second.held);
    await tick();
    expect(second.held).toHaveBeenCalledTimes(1);
    expect(first.busy).not.toHaveBeenCalled();
    expect(second.busy).not.toHaveBeenCalled();
    expect([...held]).toEqual(['getgud-game-play-3']);
    stop();
    await tick();
    expect([...held]).toEqual([]);
  });

  it('a browser without locks: the game is played (nothing to check)', () => {
    vi.stubGlobal('navigator', {});
    const onHeld = vi.fn();
    holdGame('play-4', vi.fn(), onHeld);
    expect(onHeld).toHaveBeenCalledTimes(1);
  });
});
