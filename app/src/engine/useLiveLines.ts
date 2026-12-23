import { useEffect, useRef, useState } from 'react';
import { LiveSearch, type LiveUpdate } from './liveSearch';
import { workerUrlFor, type EngineKind } from './files';

/**
 * The analysis board's lines for a position: starts when the position changes, stops when the board
 * goes away. `on` false = no engine. The worker is made once per engine choice.
 */
export function useLiveLines(fen: string | null, o: { engine: EngineKind; lines: number; seconds: number; on: boolean }) {
  const [update, setUpdate] = useState<LiveUpdate | null>(null);
  const search = useRef<LiveSearch | null>(null);

  useEffect(() => {
    const s = new LiveSearch(() => new Worker(workerUrlFor(o.engine, false)));
    search.current = s;
    return () => { s.terminate(); search.current = null; };
  }, [o.engine]);

  useEffect(() => {
    const s = search.current;
    setUpdate(null);
    if (!s || !fen || !o.on) {
      s?.stop();
      return;
    }
    let last = 0;
    s.start(fen, { lines: o.lines, seconds: o.seconds }, (u) => {
      // at most ten updates a second, the final one always
      const t = performance.now();
      if (!u.done && t - last < 100) return;
      last = t;
      setUpdate(u);
    });
  }, [fen, o.lines, o.seconds, o.on, o.engine]);

  return { update, stop: () => search.current?.stop() };
}
