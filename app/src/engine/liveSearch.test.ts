import { describe, expect, it } from 'vitest';
import { LiveSearch, type LiveUpdate } from './liveSearch';
import type { EngineWorker } from '../core/engine/pool';

const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

/** A fake engine: answers uci/isready, records commands, and lets the test send lines. */
function fake() {
  const sent: string[] = [];
  const w: EngineWorker & { say(l: string): void } = {
    onmessage: null, onerror: null,
    postMessage(c: unknown) {
      const cmd = String(c);
      sent.push(cmd);
      if (cmd === 'uci') queueMicrotask(() => w.say('uciok'));
      if (cmd === 'isready') queueMicrotask(() => w.say('readyok'));
    },
    terminate() { sent.push('<terminated>'); },
    say(l: string) { w.onmessage?.call(w as unknown as Worker, { data: l } as MessageEvent); },
  };
  return { w, sent };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('analysis board search', () => {
  it('sets the lines, thinks for the chosen time, and reports every finished depth', async () => {
    const { w, sent } = fake();
    const ups: LiveUpdate[] = [];
    const s = new LiveSearch(() => w);
    s.start(START, { lines: 2, seconds: 3 }, (u) => ups.push(u));
    await tick(); await tick();
    expect(sent).toContain('setoption name MultiPV value 2');
    expect(sent).toContain(`position fen ${START}`);
    expect(sent).toContain('go movetime 3000');
    w.say('info depth 10 seldepth 12 multipv 1 score cp -30 nodes 1000 pv d7d5 e4d5');
    expect(ups.length).toBe(0);   // depth not finished: line 2 still missing
    w.say('info depth 10 seldepth 12 multipv 2 score cp -45 nodes 1000 pv e7e5 g1f3');
    expect(ups.length).toBe(1);
    expect(ups[0].depth).toBe(10);
    expect(ups[0].lines.map((l) => l.uci)).toEqual(['d7d5', 'e7e5']);
    expect(ups[0].done).toBe(false);
    w.say('bestmove d7d5 ponder e4d5');
    expect(ups[ups.length - 1].done).toBe(true);
    expect(ups[ups.length - 1].lines[0].uci).toBe('d7d5');
  });
  it('until stopped: go infinite, and stop gives the final lines', async () => {
    const { w, sent } = fake();
    const ups: LiveUpdate[] = [];
    const s = new LiveSearch(() => w);
    s.start(START, { lines: 1, seconds: 0 }, (u) => ups.push(u));
    await tick(); await tick();
    expect(sent).toContain('go infinite');
    w.say('info depth 5 multipv 1 score cp -20 nodes 10 pv d7d5');
    s.stop();
    expect(sent[sent.length - 1]).toBe('stop');
    w.say('bestmove d7d5');
    expect(ups[ups.length - 1].done).toBe(true);
  });
  it('a new position stops the old search and ignores its late lines', async () => {
    const { w, sent } = fake();
    const ups: LiveUpdate[] = [];
    const s = new LiveSearch(() => w);
    s.start(START, { lines: 1, seconds: 0 }, (u) => ups.push({ ...u, fen: 'old' } as LiveUpdate));
    await tick(); await tick();
    s.start(AFTER_D5, { lines: 1, seconds: 0 }, (u) => ups.push(u));
    expect(sent[sent.length - 1]).toBe('stop');
    w.say('info depth 9 multipv 1 score cp 10 nodes 10 pv e7e5');   // late line of the old search
    w.say('bestmove e7e5');
    await tick(); await tick();
    expect(sent).toContain(`position fen ${AFTER_D5}`);
    w.say('info depth 4 multipv 1 score cp 40 nodes 10 pv e4d5');
    expect(ups.map((u) => u.lines[0]?.uci)).toEqual(['e4d5']);
  });
  it('a position without moves reports no lines at once', async () => {
    const { w } = fake();
    const ups: LiveUpdate[] = [];
    const mate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    new LiveSearch(() => w).start(mate, { lines: 3, seconds: 0 }, (u) => ups.push(u));
    expect(ups).toEqual([{ lines: [], depth: 0, done: true }]);
  });
});
