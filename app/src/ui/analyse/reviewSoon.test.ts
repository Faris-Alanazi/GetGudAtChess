import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApp } from '../../store/useApp';
import { useRun, type StartOptions } from './runStore';
import { forgetWaiting, reviewSoon, waitingForReview } from './reviewSoon';

const tick = () => new Promise((r) => setTimeout(r, 0));
let start: ReturnType<typeof vi.fn<(o?: StartOptions) => void>>;

beforeEach(() => {
  start = vi.fn<(o?: StartOptions) => void>();
  useRun.setState({ status: 'idle', start });
  useApp.setState({ settings: { ...useApp.getState().settings, analyseOnThisDevice: true } });
});
afterEach(() => forgetWaiting());

describe('a finished game is reviewed by the engine in the background, like a new chess.com game', () => {
  it('no run going: a background run of that game starts at once', () => {
    expect(reviewSoon(['app-1'])).toBe('now');
    expect(start).toHaveBeenCalledWith({ background: true, only: ['app-1'] });
  });

  it('a finished or stopped run is no run going', () => {
    useRun.setState({ status: 'finished' });
    expect(reviewSoon(['app-1'])).toBe('now');
    useRun.setState({ status: 'stopped' });
    expect(reviewSoon(['app-2'])).toBe('now');
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('a run already going is never interrupted: the game waits, then its run starts when that one is done', async () => {
    useRun.setState({ status: 'running' });
    expect(reviewSoon(['app-1'])).toBe('later');
    expect(reviewSoon(['hand-2', 'app-1'])).toBe('later');
    expect(start).not.toHaveBeenCalled();
    expect(waitingForReview()).toEqual(['app-1', 'hand-2']);
    useRun.setState({ status: 'paused' });
    await tick();
    expect(start).not.toHaveBeenCalled();
    useRun.setState({ status: 'finished' });
    await tick();
    expect(start).toHaveBeenCalledWith({ background: true, only: ['app-1', 'hand-2'] });
    expect(waitingForReview()).toEqual([]);
  });

  it('a run the player stopped does not start the waiting games by itself: they stay in "Analyse N games"', async () => {
    useRun.setState({ status: 'running' });
    reviewSoon(['app-1']);
    useRun.setState({ status: 'stopped' });
    await tick();
    expect(start).not.toHaveBeenCalled();
  });

  it('with "Analyse games on this computer" off, nothing runs by itself', () => {
    useApp.setState({ settings: { ...useApp.getState().settings, analyseOnThisDevice: false } });
    expect(reviewSoon(['app-1'])).toBe('off');
    expect(start).not.toHaveBeenCalled();
  });
});
