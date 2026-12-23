import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineLine } from '../../contracts/types';
import { ENGINE } from '../../contracts/config';
import { HINT_ENGINE, HintEngine, type HintPool } from './engine';

const A = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const C = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const line = (uci: string, win = 50): EngineLine => ({ uci, san: uci, win, cp: 0, pv: [uci], depth: 12 });

interface Search { fen: string; opts: { nodes: number; multipv: number }; answer(l: EngineLine[]): void; fail(e: unknown): void }

/** Stand-in engines: every search waits until the test answers it. */
function engines() {
  const searches: Search[] = [];
  let made = 0;
  let stopped = 0;
  const make = (): HintPool => {
    made++;
    return {
      analyse: (fen, opts) => new Promise<EngineLine[]>((resolve, reject) => {
        searches.push({ fen, opts, answer: resolve, fail: reject });
      }),
      terminate: () => { stopped++; },
    };
  };
  return { make, searches, fens: () => searches.map((s) => s.fen), made: () => made, stopped: () => stopped };
}

const settle = () => vi.advanceTimersByTimeAsync(HINT_ENGINE.settleMs);
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the hint engine: one extra engine, asked politely', () => {
  it('asks the app\'s engine wrapper for 300,000 nodes and one line, once the board has been still for a moment', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await vi.advanceTimersByTimeAsync(HINT_ENGINE.settleMs - 1);
    expect(e.searches).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(e.fens()).toEqual([A]);
    expect(e.searches[0].opts).toEqual({ nodes: ENGINE.exploreNodes, multipv: 1 });
    expect(ENGINE.exploreNodes).toBe(300_000);
  });

  it('stepping quickly through moves starts nothing until the player stops, then only the last position', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await vi.advanceTimersByTimeAsync(100);
    h.want([B], () => {});
    await vi.advanceTimersByTimeAsync(100);
    h.want([C], () => {});
    await settle();
    expect(e.fens()).toEqual([C]);
  });

  it('searches one position at a time; newer wishes replace older ones, and the answer under way is kept', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    h.want([B], () => {});
    await settle();
    h.want([C], () => {});
    await settle();
    expect(e.fens()).toEqual([A]); // still busy with A
    e.searches[0].answer([line('e2e4')]);
    await flush();
    expect(e.fens()).toEqual([A, C]); // B was never started
    expect(h.linesOf(A)?.[0].uci).toBe('e2e4'); // kept, for when the player steps back
  });

  it('a search that ends while the player is still stepping does not start the next one early', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    h.want([B], () => {}); // the player has just stepped on
    e.searches[0].answer([line('e2e4')]);
    await flush();
    expect(e.fens()).toEqual([A]); // B waits until the board is still
    await settle();
    expect(e.fens()).toEqual([A, B]);
  });

  it('looks at several positions for one board, most important first, and says when each is ready', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    const told: string[] = [];
    h.want([A, B], (f) => told.push(f));
    await settle();
    expect(e.fens()).toEqual([A]);
    e.searches[0].answer([line('e2e4')]);
    await flush();
    expect(told).toEqual([A]);
    expect(e.fens()).toEqual([A, B]);
    e.searches[1].answer([line('e7e5')]);
    await flush();
    expect(told).toEqual([A, B]);
  });

  it('remembers each position: asked again (even with other move counters), it needs no search', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    e.searches[0].answer([line('e2e4')]);
    await flush();
    const sameAgain = A.replace(/ 0 1$/, ' 4 9');
    h.want([sameAgain, A], () => {});
    await settle();
    expect(e.searches).toHaveLength(1);
    expect(h.linesOf(sameAgain)?.[0].uci).toBe('e2e4');
  });

  it('remembers a position with no move left too (the wrapper answers it with no lines)', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    e.searches[0].answer([]);
    await flush();
    h.want([A], () => {});
    await settle();
    expect(e.searches).toHaveLength(1);
    expect(h.linesOf(A)).toEqual([]);
  });

  it('does not search a position again while it is already being searched', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    const told: string[] = [];
    h.want([A], () => {});
    await settle();
    h.want([A], (f) => told.push(f));
    await settle();
    expect(e.searches).toHaveLength(1);
    e.searches[0].answer([line('e2e4')]);
    await flush();
    expect(told).toEqual([A]);
  });

  it('a withdrawn wish starts nothing (the player left the page); withdrawing an old wish leaves the new one', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    const cancel = h.want([A], () => {});
    cancel();
    await settle();
    expect(e.searches).toHaveLength(0);
    const old = h.want([B], () => {});
    h.want([C], () => {});
    old();
    await settle();
    expect(e.fens()).toEqual([C]);
  });

  it('uses the lines the page\'s own engine already found, instead of a second search', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.prime(A, [line('d2d4')]);
    h.want([A], () => {});
    await settle();
    expect(e.searches).toHaveLength(0);
    expect(h.linesOf(A)?.[0].uci).toBe('d2d4');
  });

  it('waits for a search the page\'s own engine is still running, rather than repeating it', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    let finish!: (l: EngineLine[]) => void;
    h.prime(B, new Promise<EngineLine[]>((resolve) => { finish = resolve; }));
    const told: string[] = [];
    h.want([B], (f) => told.push(f));
    await settle();
    expect(e.searches).toHaveLength(0);
    finish([line('e7e5')]);
    await flush();
    expect(told).toEqual([B]);
    expect(h.linesOf(B)?.[0].uci).toBe('e7e5');
  });

  it('waits longer than the free board\'s own engine (it starts 200 ms after a move), so that position is never searched twice', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await vi.advanceTimersByTimeAsync(200);
    // the free board's engine starts on the same position now (BoardLabPage: 200 ms after the move) and hands it over
    let finish!: (l: EngineLine[]) => void;
    h.prime(A, new Promise<EngineLine[]>((resolve) => { finish = resolve; }));
    await settle();
    expect(e.searches).toHaveLength(0);
    finish([line('g1f3')]);
    await flush();
    expect(h.linesOf(A)?.[0].uci).toBe('g1f3');
  });

  it('does the search itself when the page\'s own search fails', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    let fail!: (err: unknown) => void;
    h.prime(B, new Promise<EngineLine[]>((_, reject) => { fail = reject; }));
    h.want([B], () => {});
    await settle();
    expect(e.searches).toHaveLength(0);
    fail(new Error('The engine was stopped.'));
    await flush();
    expect(e.fens()).toEqual([B]);
  });

  it('drops an engine that fails, says why, and starts a fresh one for the next wish', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    const told: string[] = [];
    h.want([A, B], (f) => told.push(f));
    await settle();
    e.searches[0].fail(new Error('The engine could not start: no answer after 15 seconds.'));
    await flush();
    expect(h.problem).toMatch(/could not start/);
    expect(e.stopped()).toBe(1);
    expect(told).toEqual([A]); // the page hears of it (and can show the problem)
    expect(e.fens()).toEqual([A]); // B is not tried on the broken engine
    h.want([A], () => {});
    await settle();
    expect(e.made()).toBe(2);
    e.searches[1].answer([line('e2e4')]);
    await flush();
    expect(h.problem).toBeNull();
  });

  it('rests after two minutes with nothing to do, never during a search, and keeps what it learnt', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    await vi.advanceTimersByTimeAsync(HINT_ENGINE.idleMs + 1000);
    expect(e.stopped()).toBe(0); // busy
    e.searches[0].answer([line('e2e4')]);
    await flush();
    await vi.advanceTimersByTimeAsync(HINT_ENGINE.idleMs - 1);
    expect(e.stopped()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(e.stopped()).toBe(1);
    expect(h.linesOf(A)?.[0].uci).toBe('e2e4');
    h.want([B], () => {});
    await settle();
    expect(e.made()).toBe(2);
  });

  it('stop() ends the engine at once, and an answer from the stopped engine is dropped', async () => {
    const e = engines();
    const h = new HintEngine(e.make);
    h.want([A], () => {});
    await settle();
    h.stop();
    expect(e.stopped()).toBe(1);
    e.searches[0].answer([line('e2e4')]);
    await flush();
    expect(h.linesOf(A)).toBeUndefined();
    h.want([A], () => {});
    await settle();
    expect(e.made()).toBe(2);
  });

  it('keeps a limited number of positions, forgetting the oldest first', () => {
    const h = new HintEngine(engines().make, { ...HINT_ENGINE, keep: 2 });
    h.prime(A, [line('e2e4')]);
    h.prime(B, [line('e7e5')]);
    h.prime(C, [line('g1f3')]);
    expect(h.linesOf(A)).toBeUndefined();
    expect(h.linesOf(B)).toBeDefined();
    expect(h.linesOf(C)).toBeDefined();
  });
});
