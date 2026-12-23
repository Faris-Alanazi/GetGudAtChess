import { describe, expect, it } from 'vitest';
import { EnginePool, type EngineWorker } from './pool';

/** A fake engine worker. `answers` decides whether it replies to "uci" / "isready". */
function fakeWorker(answers: boolean) {
  const made: { terminated: boolean }[] = [];
  const create = (): EngineWorker => {
    const state = { terminated: false };
    made.push(state);
    const w: EngineWorker = {
      onmessage: null,
      onerror: null,
      postMessage(cmd: unknown) {
        if (!answers) return;
        const reply = cmd === 'uci' ? 'uciok' : cmd === 'isready' ? 'readyok' : null;
        if (reply) setTimeout(() => w.onmessage?.call(w as Worker, { data: reply } as MessageEvent), 0);
      },
      terminate() { state.terminated = true; },
    };
    return w;
  };
  return { create, made };
}

describe('EnginePool start-up', () => {
  it('fails with a clear error when the engine never answers, and stops the worker', async () => {
    const f = fakeWorker(false);
    const pool = new EnginePool(2, 'x.js', { startTimeoutMs: 30, createWorker: f.create });
    await expect(pool.ready()).rejects.toThrow(/could not start/);
    expect(f.made.length).toBe(2);
    expect(f.made.every((m) => m.terminated)).toBe(true);
  });

  it('fails at once when the engine file does not load', async () => {
    const f = fakeWorker(false);
    const pool = new EnginePool(1, 'x.js', {
      startTimeoutMs: 60_000,
      createWorker: (url) => {
        const w = f.create();
        setTimeout(() => w.onerror?.call(w as Worker, { message: `404 ${url}` } as ErrorEvent), 0);
        return w;
      },
    });
    await expect(pool.ready()).rejects.toThrow(/could not start: 404 x\.js/);
  });

  it('starts when the engine answers', async () => {
    const f = fakeWorker(true);
    const pool = new EnginePool(1, 'x.js', { startTimeoutMs: 1000, createWorker: f.create });
    await expect(pool.ready()).resolves.toBeUndefined();
    pool.terminate();
  });
});
